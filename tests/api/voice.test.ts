import { existsSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import request from "supertest";
import { afterEach, describe, expect, it } from "vitest";
import { createApp } from "../../server/src/app.js";
import { ALLOWED_ORIGIN, bearer, buildApp, expectApiError, fakeMailer, login, type FakeMailer } from "./helpers.js";

/**
 * Q47 — API v1.12 §6 quindecies « Messages vocaux » (`/api/voice-messages`) :
 * origine (absente/étrangère → 403), consentement, pot de miel, > 2 Mo → 413, octets magiques → 415, durée, limiteur 3 / 24 h,
 * 51ᵉ non écouté → 429 (Retry-After 3600), audio admin seulement (`Range`, `no-store`, `inline`, CSP sandbox),
 * stockage privé hors `/uploads`, suppression du fichier, purge (rétention), e-mail sans pièce jointe, `Permissions-Policy`.
 */

const BASE = "/api/voice-messages";
const MSG = "Merci ! Votre message vocal a bien été envoyé.";
const SAME = { Origin: ALLOWED_ORIGIN, "Sec-Fetch-Site": "same-origin" };
const DAY = 24 * 3600_000;
const pad = (head: Buffer, size = 2048) => Buffer.concat([head, Buffer.alloc(Math.max(0, size - head.length), 7)]);
// S-25 : en-têtes minimaux mais VALIDES (DocType "webm" ; Ogg BOS + OpusHead), fournis par backend et vérifiés par curl.
const WEBM_HEAD = Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42, 0x86, 0x81, 0x01, 0x42, 0xf7, 0x81, 0x01, 0x42, 0xf2, 0x81, 0x04, 0x42, 0xf3, 0x81, 0x08, 0x42, 0x82, 0x84, 0x77, 0x65, 0x62, 0x6d]);
const WEBM = pad(WEBM_HEAD);
const OGG = pad(Buffer.concat([Buffer.from("OggS\u0000\u0002", "latin1"), Buffer.alloc(20), Buffer.from([1, 19]), Buffer.from("OpusHead", "latin1")]));
const MP4 = pad(Buffer.concat([Buffer.from([0, 0, 0, 0x20]), Buffer.from("ftypM4A ", "latin1")]));
const MP3 = pad(Buffer.from([0x49, 0x44, 0x33, 0x04])); // ID3 : type non autorisé

type Ctx = ReturnType<typeof buildApp> & { auth: { Authorization: string }; clock: { t: number }; mailer: FakeMailer; dataDir: string; voiceDir: string };
let ctx: Ctx;
afterEach(() => {
  ctx?.cleanup();
  if (ctx) rmSync(ctx.dataDir, { recursive: true, force: true });
});
async function setup(opts: Parameters<typeof buildApp>[0] = {}) {
  const dataDir = mkdtempSync(path.join(tmpdir(), "portfolio-voice-"));
  const clock = { t: Date.parse("2026-10-30T10:00:00Z") };
  const mailer = fakeMailer(true);
  const voiceDir = path.join(dataDir, "voice");
  const base = buildApp({ now: () => new Date(clock.t), mailer, voiceDir, ...opts });
  ctx = Object.assign(base, { auth: bearer(await login(base.app)), clock, mailer, dataDir, voiceDir });
}
async function restart() {
  ctx.app = createApp({ config: ctx.config, db: ctx.db, mailer: ctx.mailer, voiceDir: ctx.voiceDir, now: () => new Date(ctx.clock.t) } as never) as never;
  ctx.auth = bearer(await login(ctx.app));
}
type Fields = Record<string, string>;
const fields = (extra: Fields = {}): Fields => ({ durationSec: "12", name: "Alice", email: "", consent: "true", website: "", ...extra });
function send(f: Fields = fields(), file: { buf: Buffer; type: string; name?: string } | null = { buf: WEBM, type: "audio/webm" }, headers: Record<string, string> = SAME) {
  let r = request(ctx.app).post(BASE).set(headers);
  for (const [k, v] of Object.entries(f)) r = r.field(k, v);
  if (file) r = r.attach("audio", file.buf, { filename: file.name ?? "../../etc/passwd.webm", contentType: file.type });
  return r;
}
const voiceFiles = () => (existsSync(ctx.voiceDir) ? readdirSync(ctx.voiceDir) : []);
const items = async () => {
  const b = (await request(ctx.app).get(BASE).set(ctx.auth)).body;
  return (Array.isArray(b) ? b : b.items) as Array<Record<string, any>>;
};
const setVoice = (voice: Record<string, unknown>) => request(ctx.app).patch("/api/settings").set(ctx.auth).send({ voice });

describe("POST /api/voice-messages — dépôt", () => {
  it("201 + message ; fichier privé (UUID) hors /uploads ; liste admin (non écouté) ; unread-count", async () => {
    await setup();
    const r = await send();
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    expect(r.body).toEqual({ message: MSG });
    const files = voiceFiles();
    expect(files).toHaveLength(1);
    expect(files[0]).toMatch(/^[0-9a-f-]{36}\.webm$/);
    expect(files[0]).not.toContain("passwd");
    expect(readdirSync(ctx.uploadDir).filter((f) => !f.startsWith("."))).toEqual([]);
    const it0 = (await items())[0];
    expect(it0).toMatchObject({ name: "Alice", durationSec: 12, mime: "audio/webm", listened: false });
    expect(it0.sizeBytes).toBe(WEBM.length);
    expect(Object.keys(it0).sort()).toEqual(["consentAt", "consentVersion", "createdAt", "durationSec", "email", "id", "listened", "mime", "name", "sizeBytes"]);
    expect(it0.consentAt).toMatch(/^\d{4}-\d{2}-\d{2}T/); // R-68
    expect(it0.consentVersion).toBe(1);
    const c = await request(ctx.app).get(`${BASE}/unread-count`).set(ctx.auth);
    expect(c.status).toBe(200);
    expect(JSON.stringify(c.body)).toMatch(/1/);
    expect((await request(ctx.app).get(BASE)).status).toBe(401);
    expect((await request(ctx.app).get(`/uploads/${files[0]}`)).status).toBe(404);
  });

  it("OGG et MP4 acceptés (octets magiques)", async () => {
    await setup();
    expect((await send(fields(), { buf: OGG, type: "audio/ogg" })).status).toBe(201);
    expect((await send(fields(), { buf: MP4, type: "audio/mp4" })).status).toBe(201);
    expect((await items()).map((x) => x.mime).sort()).toEqual(["audio/mp4", "audio/ogg"]);
  });

  it("origine : Origin absent → 403, étrangère → 403, Sec-Fetch-Site cross-site → 403 ; rien n'est stocké", async () => {
    await setup();
    expectApiError(await send(fields(), undefined, {}), 403, "FORBIDDEN_ORIGIN");
    expectApiError(await send(fields(), undefined, { Origin: "https://evil.example", "Sec-Fetch-Site": "cross-site" }), 403, "FORBIDDEN_ORIGIN");
    expectApiError(await send(fields(), undefined, { Origin: ALLOWED_ORIGIN, "Sec-Fetch-Site": "cross-site" }), 403, "FORBIDDEN_ORIGIN");
    expect(voiceFiles()).toEqual([]);
  });

  it("pot de miel rempli → 201 avec le même message, rien de stocké ni envoyé", async () => {
    await setup();
    const r = await send(fields({ website: "https://spam.example" }));
    expect(r.status).toBe(201);
    expect(r.body).toEqual({ message: MSG });
    expect(voiceFiles()).toEqual([]);
    expect(await items()).toEqual([]);
    expect(ctx.mailer.sent).toEqual([]);
  });

  it.each<[string, Fields]>([
    ["consentement absent", { consent: "" }],
    ["consentement false", { consent: "false" }],
    ["durée 0", { durationSec: "0" }],
    ["durée 121", { durationSec: "121" }],
    ["durée non numérique", { durationSec: "douze" }],
    ["nom > 80", { name: "n".repeat(81) }],
    ["e-mail invalide", { email: "pas-un-email" }],
    ["e-mail > 254", { email: `${"a".repeat(250)}@x.fr` }],
  ])("%s → 400, rien de stocké", async (_l, extra) => {
    await setup();
    expectApiError(await send(fields(extra)), 400, "VALIDATION_ERROR");
    expect(voiceFiles()).toEqual([]);
  });

  it("fichier absent → 400 ; deux fichiers ou un autre champ fichier → 400", async () => {
    await setup();
    expect((await send(fields(), null)).status).toBe(400);
    const two = request(ctx.app).post(BASE).set(SAME).field("durationSec", "5").field("consent", "true").field("website", "")
      .attach("audio", WEBM, { filename: "a.webm", contentType: "audio/webm" }).attach("audio", WEBM, { filename: "b.webm", contentType: "audio/webm" });
    expect((await two).status).toBe(400);
    const other = request(ctx.app).post(BASE).set(SAME).field("durationSec", "5").field("consent", "true").field("website", "")
      .attach("audio", WEBM, { filename: "a.webm", contentType: "audio/webm" }).attach("image", WEBM, { filename: "b.png", contentType: "image/png" });
    expect((await other).status).toBe(400);
    expect(voiceFiles()).toEqual([]);
  });

  it("champs multer en trop (fields 6, parts 8, fieldSize 1 Ko) → refusés, rien sur le disque (R-63)", async () => {
    await setup();
    const many = await send(fields({ a: "1", b: "2" })); // 8 champs texte > 6
    expect([400, 413]).toContain(many.status);
    const big = await send(fields({ name: "x".repeat(2000) })); // fieldSize > 1 Ko
    expect([400, 413]).toContain(big.status);
    expect(voiceFiles()).toEqual([]);
  });

  it("origine refusée AVANT la lecture du corps : Origin absent + fichier de 3 Mo → 403 (pas 413), rien d'écrit (R-62)", async () => {
    await setup();
    const r = await send(fields(), { buf: pad(WEBM_HEAD, 3 * 1024 * 1024), type: "audio/webm" }, {});
    expectApiError(r, 403, "FORBIDDEN_ORIGIN");
    expect(voiceFiles()).toEqual([]);
  });

  it("voice.enabled = false vérifié avant tout : 404 même sans Origin", async () => {
    await setup();
    expect((await setVoice({ enabled: false })).status).toBe(200);
    expect((await send(fields(), undefined, {})).status).toBe(404);
  });

  it("> 2 Mo → 413 ; rien sur le disque", async () => {
    await setup();
    const r = await send(fields(), { buf: pad(WEBM_HEAD, 2 * 1024 * 1024 + 1), type: "audio/webm" });
    expect(r.status).toBe(413);
    expect(voiceFiles()).toEqual([]);
  });

  it("faux type (octets) → 415 même si le Content-Type annonce audio/webm ; MP3 refusé", async () => {
    await setup();
    expect((await send(fields(), { buf: pad(Buffer.from("<html><script>")), type: "audio/webm" })).status).toBe(415);
    expect((await send(fields(), { buf: MP3, type: "audio/mpeg" })).status).toBe(415);
    expect((await send(fields(), { buf: OGG, type: "audio/webm" })).status, "type déduit des octets, pas de l'en-tête").not.toBe(500);
    expect(voiceFiles().filter((f) => !f.endsWith(".ogg"))).toEqual([]);
  });

  it("S-25 : en-têtes trompeurs → 415 (ftyp heic/qt, EBML + <html>, DocType matroska, Ogg sans OpusHead)", async () => {
    const ftyp = (brand: string) => pad(Buffer.concat([Buffer.from([0, 0, 0, 0x20]), Buffer.from(`ftyp${brand}`, "latin1")]));
    const bad: Array<[string, Buffer, string]> = [
      ["ftypheic", ftyp("heic"), "audio/mp4"],
      ["ftypqt", ftyp("qt  "), "audio/mp4"],
      ["EBML + html", pad(Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.from("<html><script>alert(1)</script>", "latin1")])), "audio/webm"],
      ["matroska", pad(Buffer.concat([WEBM_HEAD.subarray(0, 23), Buffer.from([0x88]), Buffer.from("matroska", "latin1")])), "audio/webm"],
      ["Ogg sans OpusHead", pad(Buffer.concat([Buffer.from("OggS\u0000\u0002", "latin1"), Buffer.alloc(20), Buffer.from([1, 19]), Buffer.from("NotAHead", "latin1")])), "audio/ogg"],
    ];
    for (const [label, buf, type] of bad) {
      await setup();
      expect((await send(fields(), { buf, type })).status, label).toBe(415);
      expect(voiceFiles(), label).toEqual([]);
    }
  });

  it("S-26 : nom vocal — CR/LF/tab → espace, contrôle et bidi retirés", async () => {
    await setup();
    expect((await send(fields({ name: "Bob\r\nBcc: x@y \u202e" }))).status).toBe(201);
    expect((await items())[0].name).toBe("Bob Bcc: x@y");
  });

  it("maxDurationSec réglé à 30 : 31 → 400, 30 → 201 ; voice.enabled = false → 404", async () => {
    await setup();
    expect((await setVoice({ maxDurationSec: 30 })).status).toBe(200);
    expectApiError(await send(fields({ durationSec: "31" })), 400, "VALIDATION_ERROR");
    expect((await send(fields({ durationSec: "30" }))).status).toBe(201);
    expect((await setVoice({ enabled: false })).status).toBe(200);
    expect((await send()).status).toBe(404);
  });

  it("réglage voice : défauts et bornes (maxDurationSec 10..120, retentionDays 1..365)", async () => {
    await setup();
    const s = (await request(ctx.app).get("/api/settings").set(ctx.auth)).body.voice;
    expect(s).toEqual({ enabled: true, maxDurationSec: 120, notifyEmail: true, retentionDays: 90 });
    for (const bad of [{ maxDurationSec: 9 }, { maxDurationSec: 121 }, { retentionDays: 0 }, { retentionDays: 366 }, { enabled: true, extra: 1 }]) expectApiError(await setVoice(bad), 400, "VALIDATION_ERROR");
  });

  it("limiteur voice 3 / 24 h / IP → 4ᵉ en 429", async () => {
    await setup({ rateLimits: { voice: { windowMs: DAY, max: 3 } } });
    for (let i = 0; i < 3; i++) expect((await send()).status).toBe(201);
    expect((await send()).status).toBe(429);
  });

  it("plafond global : 50 non écoutés → le 51ᵉ en 429 + Retry-After 3600 ; un message écouté libère une place", async () => {
    await setup();
    for (let i = 0; i < 50; i++) expect((await send()).status).toBe(201);
    const r = await send();
    expect(r.status).toBe(429);
    expect(r.headers["retry-after"]).toBe("3600");
    const first = (await items())[0];
    expect((await request(ctx.app).patch(`${BASE}/${first.id}`).set(ctx.auth).send({ listened: true })).status).toBe(200);
    expect((await send()).status).toBe(201);
  });

  it("e-mail de notification : nom échappé, durée, sans pièce jointe ni jeton", async () => {
    await setup();
    await send(fields({ name: "<img src=x onerror=alert(1)>", email: "visiteur@exemple.org" }));
    expect(ctx.mailer.sent).toHaveLength(1);
    const m = ctx.mailer.sent[0] as Record<string, unknown>;
    expect(m.attachments ?? []).toEqual([]);
    const all = JSON.stringify(m);
    expect(all).not.toContain("<img src=x");
    expect(all).not.toMatch(/token=|eyJ[A-Za-z0-9_-]{10,}/);
    // R-67 : nom et e-mail du visiteur jamais dans les en-têtes (Subject, Reply-To).
    for (const h of ["subject", "replyTo", "reply-to", "headers"]) expect(JSON.stringify(m[h] ?? ""), h).not.toMatch(/img src|onerror|visiteur@exemple\.org/);
    expect((await setVoice({ notifyEmail: false })).status).toBe(200);
    await send();
    expect(ctx.mailer.sent).toHaveLength(1);
  });
});

describe("GET /api/voice-messages/:id/audio — Admin", () => {
  it("401 anonyme ; 200 avec Content-Type stocké, no-store, inline, CSP sandbox ; Range 206 ; hors bornes 416", async () => {
    await setup();
    await send();
    const id = (await items())[0].id;
    expect((await request(ctx.app).get(`${BASE}/${id}/audio`)).status).toBe(401);
    const r = await request(ctx.app).get(`${BASE}/${id}/audio`).set(ctx.auth).buffer(true).parse((res, cb) => {
      const chunks: Buffer[] = [];
      res.on("data", (c: Buffer) => chunks.push(c));
      res.on("end", () => cb(null, Buffer.concat(chunks)));
    });
    expect(r.status).toBe(200);
    expect(r.headers["content-type"]).toMatch(/^audio\/webm/);
    expect(r.headers["cache-control"]).toMatch(/no-store/);
    expect(r.headers["content-disposition"]).toMatch(/^inline/);
    expect(r.headers["content-security-policy"]).toMatch(/sandbox/);
    expect(Buffer.compare(r.body as Buffer, WEBM)).toBe(0);
    const part = await request(ctx.app).get(`${BASE}/${id}/audio`).set(ctx.auth).set("Range", "bytes=0-3");
    expect(part.status).toBe(206);
    expect(part.headers["content-range"]).toBe(`bytes 0-3/${WEBM.length}`);
    expect((await request(ctx.app).get(`${BASE}/${id}/audio`).set(ctx.auth).set("Range", `bytes=${WEBM.length + 10}-`)).status).toBe(416);
    expect((await request(ctx.app).get(`${BASE}/${id}/audio`).set(ctx.auth).set("Range", "bytes=abc")).status, "Range invalide (R-63)").toBe(416);
    expectApiError(await request(ctx.app).get(`${BASE}/9999/audio`).set(ctx.auth), 404, "NOT_FOUND");
  });
});

describe("PATCH / DELETE / purge", () => {
  it("PATCH listened → unread-count 0 ; DELETE 204 supprime le fichier", async () => {
    await setup();
    await send();
    const id = (await items())[0].id;
    expect((await request(ctx.app).patch(`${BASE}/${id}`).send({ listened: true })).status).toBe(401);
    expect((await request(ctx.app).patch(`${BASE}/${id}`).set(ctx.auth).send({ listened: true })).body.listened).toBe(true);
    expect(JSON.stringify((await request(ctx.app).get(`${BASE}/unread-count`).set(ctx.auth)).body)).toMatch(/0/);
    expectApiError(await request(ctx.app).patch(`${BASE}/${id}`).set(ctx.auth).send({ listened: "oui" }), 400, "VALIDATION_ERROR");
    expect(voiceFiles()).toHaveLength(1);
    expect((await request(ctx.app).delete(`${BASE}/${id}`)).status).toBe(401);
    expect((await request(ctx.app).delete(`${BASE}/${id}`).set(ctx.auth)).status).toBe(204);
    expect(voiceFiles()).toEqual([]);
    expect(await items()).toEqual([]);
  });

  it("conservation : au-delà de retentionDays, ligne et fichier purgés (démarrage)", async () => {
    await setup();
    expect((await setVoice({ retentionDays: 1 })).status).toBe(200);
    await send();
    ctx.clock.t += 2 * DAY;
    await restart();
    await send();
    const left = await items();
    expect(left).toHaveLength(1);
    expect(voiceFiles()).toHaveLength(1);
  });
});

describe("Permissions-Policy (v1.12)", () => {
  it("microphone=(self) ; caméra toujours interdite", async () => {
    await setup();
    const h = String((await request(ctx.app).get("/api/health")).headers["permissions-policy"] ?? "");
    expect(h).toMatch(/microphone=\(self\)/);
    expect(h).toMatch(/camera=\(\)/);
    expect(h).not.toMatch(/microphone=\(\)/);
  });
});


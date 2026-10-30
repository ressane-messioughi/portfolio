import { randomUUID } from "node:crypto";
import { gzipSync } from "node:zlib";
import request from "supertest";
import { afterEach, describe, expect, it } from "vitest";
import { loadConfig } from "../../server/src/config/env.js";
import { baseEnv, expectApiError } from "./helpers.js";
import { CHROME, type Ctx, DAY_MS, MIN_MS, bigChunk, gz, newVisit, postChunk, replay, restart, rr, session, setupV110 } from "./v110.js";

/** Q36 (replay) — API v1.10 §6 duodecies : POST /api/replays/:sessionId/chunks, GET/DELETE /api/replays/:sessionId, purge. */

let ctx: Ctx;
afterEach(() => ctx?.cleanup());
const MB2 = 2 * 1024 * 1024;
/** ≈ 3,5 Mo décompressés en 4 chaînes de 0,9 Mo (R-24 : chaîne ≤ 1 Mo), quelques Ko compressés. */
const wide = (t = 1) => gz([{ type: 3, timestamp: t, data: Object.fromEntries(["a", "b", "c", "d"].map((k) => [k, k.repeat(900 * 1024)])) }]);
const nested = (depth: number) => {
  let d: Record<string, unknown> = {};
  for (let i = 0; i < depth; i++) d = { c: d };
  return d;
};

describe("POST /api/replays/:sessionId/chunks — ingestion", () => {
  it("204 ; replay restitué (chunks décompressés, concaténés dans l'ordre de seq) ; stockage compressé", async () => {
    ctx = await setupV110();
    const id = await newVisit(ctx);
    const a = rr(3, 1_000);
    const b = rr(2, 5_000);
    const r1 = await postChunk(ctx, id, 1, gz(b));
    expect(r1.status, r1.text).toBe(204);
    expect((await postChunk(ctx, id, 0, gz(a))).status).toBe(204);
    const r = await replay(ctx, id);
    expect(r.status).toBe(200);
    expect(Object.keys(r.body).sort()).toEqual(["durationMs", "events", "nextSeq", "sessionId", "sizeBytes", "startedAt"]);
    expect(r.body.nextSeq).toBeNull();
    expect(r.body.sessionId).toBe(id);
    expect(r.body.events).toEqual([...a, ...b]);
    expect(r.body.sizeBytes).toBe(gz(a).length + gz(b).length);
    const s = (await session(ctx, id)).body.session;
    expect(s.replay).toMatchObject({ chunks: 2, sizeBytes: r.body.sizeBytes });
    // Stocké compressé tel que reçu : aucune colonne ne contient le JSON en clair.
    const tables = (ctx.db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all() as Array<{ name: string }>).map((t) => t.name);
    const dump = tables.filter((t) => /replay/.test(t)).map((t) => JSON.stringify(ctx.db.prepare(`SELECT * FROM "${t}"`).all())).join("");
    expect(dump).not.toContain('"timestamp":1000');
  });

  it("seq déjà reçu → 204 idempotent (pas de doublon) ; seq invalide → 400", async () => {
    ctx = await setupV110();
    const id = await newVisit(ctx);
    expect((await postChunk(ctx, id, 0, gz(rr(2)))).status).toBe(204);
    expect((await postChunk(ctx, id, 0, gz(rr(4)))).status).toBe(204);
    const r = await replay(ctx, id);
    expect(r.body.events).toHaveLength(2);
    for (const seq of [-1, 10000, 1.5, "abc", undefined]) expectApiError(await postChunk(ctx, id, seq, gz(rr(1))), 400, "VALIDATION_ERROR");
  });

  it("gzip invalide → 400 ; JSON invalide → 400", async () => {
    ctx = await setupV110();
    const id = await newVisit(ctx);
    expectApiError(await postChunk(ctx, id, 0, Buffer.from("pas du gzip")), 400, "VALIDATION_ERROR");
    expectApiError(await postChunk(ctx, id, 1, gzipSync(Buffer.from("{pas json"))), 400, "VALIDATION_ERROR");
    expect((await replay(ctx, id)).status).toBe(404);
  });

  it.each([
    ["objet au lieu d'un tableau", { type: 3, timestamp: 1, data: {} }],
    ["tableau vide", []],
    ["> 5000 événements", Array.from({ length: 5001 }, (_, i) => ({ type: 3, timestamp: i, data: {} }))],
    ["type 7", [{ type: 7, timestamp: 1, data: {} }]],
    ["type -1", [{ type: -1, timestamp: 1, data: {} }]],
    ["type décimal", [{ type: 2.5, timestamp: 1, data: {} }]],
    ["timestamp chaîne", [{ type: 3, timestamp: "1", data: {} }]],
    ["data absent", [{ type: 3, timestamp: 1 }]],
    ["data tableau", [{ type: 3, timestamp: 1, data: [] }]],
    ["data null", [{ type: 3, timestamp: 1, data: null }]],
  ])("structure invalide (%s) → 400", async (_l, content) => {
    ctx = await setupV110();
    const id = await newVisit(ctx);
    expectApiError(await postChunk(ctx, id, 0, gz(content)), 400, "VALIDATION_ERROR");
  });

  it("5000 événements acceptés (borne haute)", async () => {
    ctx = await setupV110();
    const id = await newVisit(ctx);
    expect((await postChunk(ctx, id, 0, gz(Array.from({ length: 5000 }, (_, i) => ({ type: 3, timestamp: i, data: {} }))))).status).toBe(204);
  });

  it("corps compressé > 256 Ko → 413", async () => {
    ctx = await setupV110();
    const id = await newVisit(ctx);
    const body = bigChunk(270);
    expect(body.length).toBeGreaterThan(256 * 1024);
    expectApiError(await postChunk(ctx, id, 0, body), 413, "PAYLOAD_TOO_LARGE");
    expect(bigChunk(240).length).toBeLessThan(256 * 1024);
    expect((await postChunk(ctx, id, 1, bigChunk(240))).status).toBe(204);
  });

  it("bombe gzip (> 4 Mo décompressés, quelques Ko compressés) → 413, rien stocké", async () => {
    ctx = await setupV110();
    const id = await newVisit(ctx);
    const bomb = gz([{ type: 3, timestamp: 1, data: { s: "a".repeat(5 * 1024 * 1024) } }]);
    expect(bomb.length).toBeLessThan(64 * 1024);
    expectApiError(await postChunk(ctx, id, 0, bomb), 413, "PAYLOAD_TOO_LARGE");
    expect((await replay(ctx, id)).status).toBe(404);
    expect((await postChunk(ctx, id, 1, wide())).status, "≈ 3,5 Mo décompressés (chaînes ≤ 1 Mo) : accepté").toBe(204);
  });

  it("plafond 2 Mo compressés cumulés → 409 REPLAY_LIMIT_REACHED ; stockage ≤ 2 Mo ; refus ensuite", async () => {
    ctx = await setupV110();
    const id = await newVisit(ctx);
    let seq = 0;
    let got409 = false;
    for (; seq < 12; seq++) {
      const r = await postChunk(ctx, id, seq, bigChunk(240));
      if (r.status === 409) {
        expectApiError(r, 409, "REPLAY_LIMIT_REACHED");
        got409 = true;
        break;
      }
      expect(r.status, `chunk ${seq}`).toBe(204);
    }
    expect(got409, "409 atteint avant 12 × 240 Ko").toBe(true);
    expect(seq, "pas de 409 avant ~2 Mo").toBeGreaterThanOrEqual(8);
    expect((await replay(ctx, id)).body.sizeBytes).toBeLessThanOrEqual(MB2);
    expectApiError(await postChunk(ctx, id, seq + 1, gz(rr(1))), 409, "REPLAY_LIMIT_REACHED");
  });

  it("R-16 : 32 Mo décompressés cumulés par session → 409 REPLAY_LIMIT_REACHED", async () => {
    ctx = await setupV110();
    const id = await newVisit(ctx);
    let got = -1;
    for (let seq = 0; seq < 12; seq++) {
      const r = await postChunk(ctx, id, seq, wide(seq));
      if (r.status === 409) {
        expectApiError(r, 409, "REPLAY_LIMIT_REACHED");
        got = seq;
        break;
      }
      expect(r.status, `chunk ${seq}`).toBe(204);
    }
    expect(got, "409 entre le 9e et le 11e chunk de 3,5 Mo").toBeGreaterThanOrEqual(8);
    expect(got).toBeLessThanOrEqual(10);
  });

  it("R-24 : profondeur > 64, > 200 000 valeurs, chaîne > 1 Mo, nœud meta http-equiv → 400 ; profondeur 60 acceptée", async () => {
    ctx = await setupV110();
    const id = await newVisit(ctx);
    expect((await postChunk(ctx, id, 0, gz([{ type: 3, timestamp: 1, data: nested(60) }]))).status).toBe(204);
    expectApiError(await postChunk(ctx, id, 1, gz([{ type: 3, timestamp: 1, data: nested(70) }])), 400, "VALIDATION_ERROR");
    expectApiError(await postChunk(ctx, id, 2, gz([{ type: 3, timestamp: 1, data: { v: Array.from({ length: 200_001 }, () => 0) } }])), 400, "VALIDATION_ERROR");
    expectApiError(await postChunk(ctx, id, 3, gz([{ type: 3, timestamp: 1, data: { s: "x".repeat(1024 * 1024 + 1) } }])), 400, "VALIDATION_ERROR");
    const meta = (attrs: Record<string, string>) => [{ type: 2, timestamp: 1, data: { node: { type: 0, id: 1, childNodes: [{ type: 2, id: 2, tagName: "html", attributes: {}, childNodes: [{ type: 2, id: 3, tagName: "meta", attributes: attrs, childNodes: [] }] }] }, initialOffset: { top: 0, left: 0 } } }];
    expectApiError(await postChunk(ctx, id, 4, gz(meta({ "http-equiv": "refresh", content: "0;url=https://evil.test/" }))), 400, "VALIDATION_ERROR");
    expectApiError(await postChunk(ctx, id, 5, gz(meta({ "HTTP-EQUIV": "Refresh", content: "0" }))), 400, "VALIDATION_ERROR");
    // mutation incrémentale (type 3) ajoutant un meta http-equiv
    const add = [{ type: 3, timestamp: 2, data: { source: 0, texts: [], attributes: [], removes: [], adds: [{ parentId: 2, nextId: null, node: { type: 2, id: 9, tagName: "meta", attributes: { "http-equiv": "refresh", content: "0" }, childNodes: [] } }] } }];
    expectApiError(await postChunk(ctx, id, 6, gz(add)), 400, "VALIDATION_ERROR");
    expect((await postChunk(ctx, id, 7, gz(meta({ name: "viewport", content: "width=device-width" })))).status, "meta sans http-equiv accepté").toBe(204);
    expect((await replay(ctx, id)).body.events).toHaveLength(2);
  });

  it("R-19 : chunk depuis une autre empreinte (autre UA) → 204 sans stockage", async () => {
    ctx = await setupV110();
    const id = await newVisit(ctx);
    expect((await postChunk(ctx, id, 0, gz(rr(1)), { "User-Agent": `${CHROME} Intrus` })).status).toBe(204);
    expect((await replay(ctx, id)).status).toBe(404);
  });

  it("R-17 : quota global (replayQuotaMb = 100) dépassé → replays les plus anciens purgés jusqu'à 90 %, chunk courant accepté", { timeout: 240_000 }, async () => {
    ctx = await setupV110();
    expect((await request(ctx.app).patch("/api/settings").set(ctx.auth).send({ analytics: { replayQuotaMb: 100 } })).status).toBe(200);
    const sessions: string[] = [];
    const chunk = bigChunk(240);
    const perSession = 8; // 8 × 240 Ko ≈ 1,9 Mo (sous le plafond de 2 Mo)
    for (let s = 0; s < 56; s++) {
      const ua = `${CHROME} S${s}-${s % 5}`;
      const id = await newVisit(ctx, {}, ua);
      sessions.push(id);
      for (let i = 0; i < perSession; i++) expect((await postChunk(ctx, id, i, chunk, { "User-Agent": ua })).status, `session ${s} chunk ${i}`).toBe(204);
      ctx.advance(1000);
    }
    const total = ctx.db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name LIKE '%replay%'").all();
    expect(total.length).toBeGreaterThan(0);
    expect((await replay(ctx, sessions[0])).status, "la plus ancienne session est purgée").toBe(404);
    expect((await replay(ctx, sessions.at(-1)!)).status, "la plus récente (chunk courant accepté) reste").toBe(200);
    const sizes = await Promise.all(sessions.map(async (id) => ((await replay(ctx, id)).body.sizeBytes as number | undefined) ?? 0));
    expect(sizes.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(100 * 1024 * 1024);
  });

  it("plafond 30 min depuis le premier chunk → 409 REPLAY_LIMIT_REACHED", async () => {
    ctx = await setupV110();
    const id = await newVisit(ctx);
    expect((await postChunk(ctx, id, 0, gz(rr(1)))).status).toBe(204);
    ctx.advance(29 * MIN_MS);
    expect((await postChunk(ctx, id, 1, gz(rr(1)))).status).toBe(204);
    ctx.advance(2 * MIN_MS);
    expectApiError(await postChunk(ctx, id, 2, gz(rr(1))), 409, "REPLAY_LIMIT_REACHED");
  });

  it("session inconnue, de plus de 24 h → 204 sans stockage", async () => {
    ctx = await setupV110();
    const unknown = randomUUID();
    expect((await postChunk(ctx, unknown, 0, gz(rr(1)))).status).toBe(204);
    expect((await replay(ctx, unknown)).status).toBe(404);
    const id = await newVisit(ctx);
    ctx.advance(DAY_MS + MIN_MS);
    expect((await postChunk(ctx, id, 0, gz(rr(1)))).status).toBe(204);
    expect((await replay(ctx, id)).status).toBe(404);
  });

  it("jeton admin, replayEnabled=false, analytics.enabled=false → 204 sans stockage ; Sec-GPC ignoré (enregistré)", async () => {
    ctx = await setupV110();
    const id = await newVisit(ctx);
    expect((await postChunk(ctx, id, 0, gz(rr(1)), ctx.auth)).status).toBe(204);
    expect((await replay(ctx, id)).status).toBe(404);
    expect((await postChunk(ctx, id, 1, gz(rr(1)), { "Sec-GPC": "1", DNT: "1" })).status).toBe(204);
    expect((await replay(ctx, id)).body.events).toHaveLength(1);
    await request(ctx.app).patch("/api/settings").set(ctx.auth).send({ analytics: { replayEnabled: false } });
    expect((await postChunk(ctx, id, 2, gz(rr(1)))).status).toBe(204);
    await request(ctx.app).patch("/api/settings").set(ctx.auth).send({ analytics: { replayEnabled: true, enabled: false } });
    expect((await postChunk(ctx, id, 3, gz(rr(1)))).status).toBe(204);
    expect((await replay(ctx, id)).body.events, "seul le chunk GPC est stocké").toHaveLength(1);
  });

  it("limiteur replay : 429 au-delà ; exclu du global ; défaut 150 / 30 min / IP", async () => {
    ctx = await setupV110({ rateLimits: { replay: { windowMs: 60_000, max: 2 }, global: { windowMs: 60_000, max: 1000 } } });
    const id = await newVisit(ctx);
    for (let i = 0; i < 2; i++) expect((await postChunk(ctx, id, i, gz(rr(1)))).status).toBe(204);
    expectApiError(await postChunk(ctx, id, 2, gz(rr(1))), 429, "RATE_LIMITED");
    expect((loadConfig(baseEnv()).rateLimits as Record<string, unknown>).replay).toEqual({ windowMs: 30 * 60_000, max: 150 });
  });

  it("aucun cookie posé ; Content-Type JSON refusé ou ignoré sans 500", async () => {
    ctx = await setupV110();
    const id = await newVisit(ctx);
    const r = await postChunk(ctx, id, 0, gz(rr(1)));
    expect(r.headers["set-cookie"]).toBeUndefined();
    const j = await request(ctx.app).post(`/api/replays/${id}/chunks?seq=1`).set({ "User-Agent": CHROME, "Content-Type": "application/json" }).send(JSON.stringify(rr(1)));
    expect(j.status).toBeLessThan(500);
  });
});

describe("GET / DELETE /api/replays/:sessionId — admin", () => {
  it("401 anonyme ; 404 sans replay ; DELETE 204 (replay seul, visite conservée)", async () => {
    ctx = await setupV110();
    const id = await newVisit(ctx);
    expectApiError(await request(ctx.app).get(`/api/replays/${id}`), 401, "UNAUTHORIZED");
    expectApiError(await request(ctx.app).delete(`/api/replays/${id}`), 401, "UNAUTHORIZED");
    expectApiError(await replay(ctx, id), 404, "NOT_FOUND");
    await postChunk(ctx, id, 0, gz(rr(2)));
    expect((await request(ctx.app).delete(`/api/replays/${id}`).set(ctx.auth)).status).toBe(204);
    expectApiError(await replay(ctx, id), 404, "NOT_FOUND");
    const s = await session(ctx, id);
    expect(s.status).toBe(200);
    expect(s.body.session.replay).toBeNull();
  });

  it("R-16 : pagination fromSeq / nextSeq (≤ 8 Mo décompressés par page, au moins un chunk) ; concaténation = tout", async () => {
    ctx = await setupV110();
    const id = await newVisit(ctx);
    for (let seq = 0; seq < 5; seq++) expect((await postChunk(ctx, id, seq, wide(seq))).status).toBe(204);
    const all: unknown[] = [];
    let from: number | null = 0;
    let pages = 0;
    while (from !== null && pages < 10) {
      const r = await request(ctx.app).get(`/api/replays/${id}?fromSeq=${from}`).set(ctx.auth);
      expect(r.status).toBe(200);
      expect(r.body.events.length).toBeGreaterThan(0);
      expect(JSON.stringify(r.body.events).length, "≤ 8 Mo par page (+ marge JSON)").toBeLessThanOrEqual(8.5 * 1024 * 1024);
      all.push(...r.body.events);
      if (r.body.nextSeq !== null) expect(r.body.nextSeq).toBeGreaterThan(from);
      from = r.body.nextSeq;
      pages++;
    }
    expect(pages).toBeGreaterThanOrEqual(3);
    expect(all.map((e: any) => e.timestamp)).toEqual([0, 1, 2, 3, 4]);
  });
});

describe("purge replayRetentionDays (démarrage)", () => {
  it("replays au-delà de 30 jours supprimés (visite conservée) ; récents conservés", async () => {
    ctx = await setupV110();
    ctx.advance(-40 * DAY_MS);
    const old = await newVisit(ctx);
    await postChunk(ctx, old, 0, gz(rr(1)));
    ctx.advance(40 * DAY_MS);
    const recent = await newVisit(ctx, {}, `${CHROME} Recent`);
    await postChunk(ctx, recent, 0, gz(rr(1)), { "User-Agent": `${CHROME} Recent` });
    await restart(ctx);
    expect((await replay(ctx, old)).status).toBe(404);
    expect((await session(ctx, old)).status).toBe(200);
    expect((await replay(ctx, recent)).status).toBe(200);
  });
});

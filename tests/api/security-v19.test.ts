import { Writable } from "node:stream";
import { pino } from "pino";
import sharp from "sharp";
import request from "supertest";
import { afterEach, describe, expect, it } from "vitest";
import { loadConfig } from "../../server/src/config/env.js";
import { baseEnv } from "./env.js";
import { bearer, buildApp, detailPaths, expectApiError, login } from "./helpers.js";

/** Q30 — API v1.9, correctifs de l'audit (S-01…S-08). */

let ctx: ReturnType<typeof buildApp>;
afterEach(() => ctx?.cleanup());

/** Logger pino capturant chaque ligne JSON. */
function captureLogger() {
  const lines: string[] = [];
  const stream = new Writable({
    write(chunk, _enc, cb) {
      lines.push(String(chunk));
      cb();
    },
  });
  return { lines, logger: pino({ level: "trace" }, stream) };
}

describe("S-03 : POST /api/auth/logout", () => {
  it("204 ; l'ancien jeton reçoit ensuite 401 ; une nouvelle connexion fonctionne", async () => {
    ctx = buildApp();
    const old = bearer(await login(ctx.app));
    expect((await request(ctx.app).get("/api/prospects").set(old)).status).toBe(200);
    const out = await request(ctx.app).post("/api/auth/logout").set(old);
    expect(out.status, JSON.stringify(out.body)).toBe(204);
    expectApiError(await request(ctx.app).get("/api/prospects").set(old), 401, "UNAUTHORIZED");
    expectApiError(await request(ctx.app).post("/api/auth/logout").set(old), 401, "UNAUTHORIZED");
    const fresh = bearer(await login(ctx.app));
    expect((await request(ctx.app).get("/api/prospects").set(fresh)).status).toBe(200);
  });

  it("sans jeton → 401", async () => {
    ctx = buildApp();
    expectApiError(await request(ctx.app).post("/api/auth/logout"), 401, "UNAUTHORIZED");
  });

  it("tous les jetons émis avant le logout sont invalidés", async () => {
    ctx = buildApp();
    const a = bearer(await login(ctx.app));
    const b = bearer(await login(ctx.app));
    expect((await request(ctx.app).post("/api/auth/logout").set(a)).status).toBe(204);
    expectApiError(await request(ctx.app).get("/api/prospects").set(b), 401, "UNAUTHORIZED");
  });
});

describe("S-01/S-02 : journaux minimaux", () => {
  it("ni jeton admin, ni X-Chat-Token, ni cookie, ni user-agent ; IP tronquée ; méthode, chemin, statut présents", async () => {
    const cap = captureLogger();
    ctx = buildApp({ logger: cap.logger });
    const token = await login(ctx.app);
    await request(ctx.app).get("/api/prospects").set(bearer(token)).set("User-Agent", "NavigateurEspion/1.0").set("Cookie", "sid=COOKIE-SECRET").set("X-Forwarded-For", "203.0.113.77");
    const chat = await request(ctx.app).post("/api/chat/conversations").send({});
    const chatToken = chat.body.visitorToken as string | undefined;
    if (chat.body.conversation?.id && chatToken) {
      await request(ctx.app).get(`/api/chat/conversations/${chat.body.conversation.id}/messages`).set("X-Chat-Token", chatToken).set("X-Forwarded-For", "2001:4860:1234:5678::9");
    }
    const all = cap.lines.join("\n");
    expect(cap.lines.length, "des lignes de journal sont produites").toBeGreaterThan(0);
    expect(all).toMatch(/\/api\/prospects/);
    expect(all).not.toContain(token);
    expect(all).not.toMatch(/Bearer /);
    if (chatToken) expect(all).not.toContain(chatToken);
    expect(all).not.toContain("COOKIE-SECRET");
    expect(all).not.toContain("NavigateurEspion");
    expect(all, "IPv4 complète du visiteur").not.toContain("203.0.113.77");
    expect(all, "IPv6 complète du visiteur").not.toMatch(/2001:4860:1234:5678::9|2001:4860:1234:5678:0:0:0:9/i);
    expect(all, "IP tronquée /24 journalisée").toMatch(/203\.0\.113\.0/);
    expect(all, "pas de port source").not.toMatch(/remotePort|"port"/);
  });
});

describe("S-08 : TRUST_PROXY", () => {
  const failLogin = (xff: string) => request(ctx.app).post("/api/auth/login").set("X-Forwarded-For", xff).send({ email: "x@example.com", password: "mauvais-mot-de-passe" });

  it("source non fiable (TRUST_PROXY ne couvre pas 127.0.0.1) : X-Forwarded-For ignoré pour le limiteur", async () => {
    ctx = buildApp({ env: { TRUST_PROXY: "10.0.0.0/8" }, rateLimits: { login: { windowMs: 60_000, max: 2 } } });
    await failLogin("198.51.100.1");
    await failLogin("198.51.100.2");
    expectApiError(await failLogin("198.51.100.3"), 429, "RATE_LIMITED");
  });

  it("source fiable (loopback, défaut) : X-Forwarded-For pris en compte (IP différentes = compteurs distincts)", async () => {
    ctx = buildApp({ env: { TRUST_PROXY: "loopback" }, rateLimits: { login: { windowMs: 60_000, max: 2 } } });
    for (const ip of ["198.51.100.1", "198.51.100.2", "198.51.100.3", "198.51.100.4"]) expect((await failLogin(ip)).status).toBe(401);
  });

  it.each(["true", "TRUE", "abc", "11", "-1", "10.0.0.0/33"])("TRUST_PROXY=%s refusé au démarrage", (value) => {
    expect(() => loadConfig(baseEnv({ TRUST_PROXY: value }))).toThrow();
  });

  it.each(["loopback", "1", "172.18.0.0/16", "loopback, 10.0.0.1", "linklocal,uniquelocal"])("TRUST_PROXY=%s accepté", (value) => {
    expect(() => loadConfig(baseEnv({ TRUST_PROXY: value }))).not.toThrow();
  });
});

describe("S-05 : GIF polyglotte ré-encodé", () => {
  it("la charge utile ajoutée au GIF disparaît du fichier stocké", async () => {
    ctx = buildApp();
    const auth = bearer(await login(ctx.app));
    const gif = await sharp({ create: { width: 40, height: 20, channels: 3, background: "#ff0000" } }).gif().toBuffer();
    const payload = "<script>alert('polyglotte')</script><?php system($_GET['c']); ?>";
    const poly = Buffer.concat([gif, Buffer.from(payload)]);
    const res = await request(ctx.app).post("/api/uploads").set(auth).attach("file", poly, { filename: "poly.gif", contentType: "image/gif" });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    const served = await request(ctx.app).get(res.body.url).buffer(true).parse((r, cb) => {
      const parts: Buffer[] = [];
      r.on("data", (c: Buffer) => parts.push(c));
      r.on("end", () => cb(null, Buffer.concat(parts)));
    });
    const body = served.body as Buffer;
    expect(body.subarray(0, 6).toString("latin1")).toMatch(/^GIF8[79]a/);
    expect(body.toString("latin1")).not.toContain("polyglotte");
    expect(body.toString("latin1")).not.toContain("<?php");
    expect((await sharp(body).metadata()).format).toBe("gif");
  });
});

describe("/uploads : en-tête sandbox (sauf PDF)", () => {
  it("image : CSP default-src 'none'; sandbox — PDF : sans sandbox", async () => {
    ctx = buildApp();
    const auth = bearer(await login(ctx.app));
    const png = await request(ctx.app).post("/api/uploads").set(auth).attach("file", await sharp({ create: { width: 10, height: 10, channels: 3, background: "#000" } }).png().toBuffer(), { filename: "a.png", contentType: "image/png" });
    const pdf = await request(ctx.app).post("/api/uploads").set(auth).attach("file", Buffer.from("%PDF-1.4\n%%EOF\n" + " ".repeat(200)), { filename: "a.pdf", contentType: "application/pdf" });
    const img = await request(ctx.app).get(png.body.url);
    expect(String(img.headers["content-security-policy"])).toMatch(/default-src 'none'/);
    expect(String(img.headers["content-security-policy"])).toMatch(/(^|;)\s*sandbox\s*(;|$)/);
    for (const v of [png.body.variants?.w480].filter(Boolean)) expect(String((await request(ctx.app).get(v)).headers["content-security-policy"])).toMatch(/sandbox/);
    const doc = await request(ctx.app).get(pdf.body.url);
    expect(doc.status).toBe(200);
    expect(String(doc.headers["content-security-policy"] ?? "")).not.toMatch(/(^|;)\s*sandbox/);
  });
});

describe("S-06 : chemins internes normalisés", () => {
  it.each([
    "/uploads/%2e%2e/secret.png",
    "/uploads/%2E%2E/%2E%2E/etc/passwd",
    "/uploads/a%2fb.png",
    "/uploads/a%5cb.png",
    "/uploads/..\\secret.png",
    "/uploads/../server/.env",
    "/assets/../uploads/x.png",
    "/uploads/./x.png",
    "/uploads/x/%2e/y.png",
  ])("avatarUrl %s → 400", async (url) => {
    ctx = buildApp();
    const auth = bearer(await login(ctx.app));
    const res = await request(ctx.app).patch("/api/settings").set(auth).send({ avatarUrl: url });
    expectApiError(res, 400, "VALIDATION_ERROR");
    expect(detailPaths(res)).toContain("avatarUrl");
  });

  it("mêmes règles sur projet (coverImage, gallery) et LinkedIn (bannerUrl)", async () => {
    ctx = buildApp();
    const auth = bearer(await login(ctx.app));
    const proj = await request(ctx.app).post("/api/projects").set(auth).send({ title: "T", slug: "t-chemins", coverImage: "/uploads/%2e%2e/x.png" });
    expectApiError(proj, 400, "VALIDATION_ERROR");
    const gal = await request(ctx.app).post("/api/projects").set(auth).send({ title: "T", slug: "t-chemins-2", gallery: ["/uploads/ok.png", "/uploads/a%5cb.png"] });
    expectApiError(gal, 400, "VALIDATION_ERROR");
    const li = await request(ctx.app).patch("/api/settings").set(auth).send({ linkedin: { bannerUrl: "/uploads/%2f/x.png" } });
    expectApiError(li, 400, "VALIDATION_ERROR");
  });

  it("chemin sain accepté et stocké tel quel", async () => {
    ctx = buildApp();
    const auth = bearer(await login(ctx.app));
    const res = await request(ctx.app).patch("/api/settings").set(auth).send({ avatarUrl: "/assets/avatar.webp" });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.avatarUrl).toBe("/assets/avatar.webp");
  });
});

describe("B30 : anti-cadrage", () => {
  it("/api : frame-ancestors 'none' + X-Frame-Options DENY ; /uploads : 'self' / SAMEORIGIN", async () => {
    ctx = buildApp();
    const api = await request(ctx.app).get("/api/health");
    expect(String(api.headers["content-security-policy"])).toMatch(/frame-ancestors 'none'/);
    expect(String(api.headers["x-frame-options"]).toUpperCase()).toBe("DENY");
    const auth = bearer(await login(ctx.app));
    const png = await request(ctx.app).post("/api/uploads").set(auth).attach("file", await sharp({ create: { width: 10, height: 10, channels: 3, background: "#000" } }).png().toBuffer(), { filename: "a.png", contentType: "image/png" });
    const up = await request(ctx.app).get(png.body.url);
    expect(String(up.headers["x-frame-options"]).toUpperCase()).toBe("SAMEORIGIN");
  });
});

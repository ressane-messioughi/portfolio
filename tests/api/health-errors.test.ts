import request from "supertest";
import { afterEach, describe, expect, it } from "vitest";
import { ALLOWED_ORIGIN, ISO_RE, buildApp, expectApiError } from "./helpers.js";

let ctx: ReturnType<typeof buildApp>;
afterEach(() => ctx?.cleanup());

describe("GET /api/health", () => {
  it("200 avec la forme du contrat", async () => {
    ctx = buildApp();
    const res = await request(ctx.app).get("/api/health");
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: "ok", db: "ok" });
    expect(typeof res.body.version).toBe("string");
    expect(Number.isInteger(res.body.uptime)).toBe(true);
    expect(res.body.uptime).toBeGreaterThanOrEqual(0);
    expect(res.body.timestamp).toMatch(ISO_RE);
    expect(["enabled", "disabled"]).toContain(res.body.mail);
  });

  it('mail = "disabled" quand MAIL_ENABLED=false', async () => {
    ctx = buildApp({ env: { MAIL_ENABLED: "false", SMTP_HOST: "smtp.example.com", MAIL_TO: "a@b.fr" } });
    const res = await request(ctx.app).get("/api/health");
    expect(res.body.mail).toBe("disabled");
  });

  it('mail = "disabled" quand SMTP_HOST est vide', async () => {
    ctx = buildApp({ env: { MAIL_ENABLED: "true", SMTP_HOST: "", MAIL_TO: "a@b.fr" } });
    const res = await request(ctx.app).get("/api/health");
    expect(res.body.mail).toBe("disabled");
  });

  it("503 quand la base est indisponible", async () => {
    ctx = buildApp();
    const { app, db } = ctx;
    db.close();
    const res = await request(app).get("/api/health");
    expect(res.status).toBe(503);
    expect(res.body).toMatchObject({ status: "error", db: "error" });
    ctx = { ...ctx, cleanup: () => undefined };
  });
});

describe("Erreurs génériques", () => {
  it("404 NOT_FOUND sur une route /api inconnue (toutes méthodes)", async () => {
    ctx = buildApp();
    expectApiError(await request(ctx.app).get("/api/nexiste-pas"), 404, "NOT_FOUND");
    expectApiError(await request(ctx.app).post("/api/nexiste/pas").send({}), 404, "NOT_FOUND");
  });

  it("400 INVALID_JSON sur un corps non parsable", async () => {
    ctx = buildApp();
    const res = await request(ctx.app)
      .post("/api/contact")
      .set("Content-Type", "application/json")
      .send('{"name": "oups"');
    expectApiError(res, 400, "INVALID_JSON");
  });

  it("413 PAYLOAD_TOO_LARGE sur un corps JSON > 1 Mo", async () => {
    ctx = buildApp();
    const big = JSON.stringify({ name: "Test", email: "a@b.fr", subject: "Sujet", message: "x".repeat(1_100_000) });
    const res = await request(ctx.app).post("/api/contact").set("Content-Type", "application/json").send(big);
    expectApiError(res, 413, "PAYLOAD_TOO_LARGE");
  });

  it("en-têtes helmet présents", async () => {
    ctx = buildApp();
    const res = await request(ctx.app).get("/api/health");
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
    expect(res.headers["x-powered-by"]).toBeUndefined();
  });
});

describe("CORS", () => {
  it("autorise une origine de CORS_ORIGIN (préflight)", async () => {
    ctx = buildApp();
    const res = await request(ctx.app)
      .options("/api/projects")
      .set("Origin", ALLOWED_ORIGIN)
      .set("Access-Control-Request-Method", "POST")
      .set("Access-Control-Request-Headers", "Content-Type, Authorization");
    expect(res.status).toBeLessThan(300);
    expect(res.headers["access-control-allow-origin"]).toBe(ALLOWED_ORIGIN);
    const allowed = String(res.headers["access-control-allow-headers"] ?? "").toLowerCase();
    expect(allowed).toContain("content-type");
    expect(allowed).toContain("authorization");
    expect(res.headers["access-control-allow-credentials"]).toBeUndefined();
  });

  it("accepte la 2e origine de la liste", async () => {
    ctx = buildApp();
    const res = await request(ctx.app).get("/api/health").set("Origin", "https://ressane.fr");
    expect(res.headers["access-control-allow-origin"]).toBe("https://ressane.fr");
  });

  it("n'autorise pas une origine inconnue", async () => {
    ctx = buildApp();
    const res = await request(ctx.app).get("/api/health").set("Origin", "https://evil.example");
    expect(res.headers["access-control-allow-origin"]).toBeUndefined();
  });
});

describe("Limiteur global", () => {
  it("429 RATE_LIMITED au-delà de la limite globale sur /api, avec en-têtes", async () => {
    ctx = buildApp({ rateLimits: { global: { windowMs: 60_000, max: 3 } } });
    for (let i = 0; i < 3; i++) expect((await request(ctx.app).get("/api/blog/tags")).status).toBe(200);
    const res = await request(ctx.app).get("/api/blog/tags");
    expectApiError(res, 429, "RATE_LIMITED");
    expect(res.headers["retry-after"]).toBeDefined();
    const hasRateLimitHeader = Object.keys(res.headers).some((h) => h.startsWith("ratelimit"));
    expect(hasRateLimitHeader).toBe(true);
  });
});

import request from "supertest";
import { afterEach, describe, expect, it } from "vitest";
import { ALLOWED_ORIGIN, PNG_1PX, bearer, buildApp, login } from "./helpers.js";

let ctx: ReturnType<typeof buildApp>;
afterEach(() => ctx?.cleanup());

describe("En-têtes de sécurité (Q7)", () => {
  it("helmet : CSP, nosniff, pas de x-powered-by sur l'API", async () => {
    ctx = buildApp();
    const res = await request(ctx.app).get("/api/health");
    expect(res.headers["x-powered-by"]).toBeUndefined();
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
    expect(res.headers["content-security-policy"]).toMatch(/default-src 'self'/);
    expect(res.headers["content-security-policy"]).toMatch(/object-src 'none'/);
    expect(res.headers["content-security-policy"]).not.toMatch(/script-src[^;]*'unsafe-(inline|eval)'/);
  });

  it("fichiers /uploads servis avec nosniff (un faux PNG ne peut pas être interprété comme HTML)", async () => {
    ctx = buildApp();
    const token = await login(ctx.app);
    const up = await request(ctx.app)
      .post("/api/uploads")
      .set(bearer(token))
      .attach("file", PNG_1PX, { filename: "a.png", contentType: "image/png" });
    expect(up.status).toBe(201);
    const served = await request(ctx.app).get(up.body.url);
    expect(served.headers["x-content-type-options"]).toBe("nosniff");
    expect(served.headers["content-type"]).toMatch(/^image\/png/);
  });

  it("CORS : origine autorisée reflétée, origine inconnue non autorisée, pas de credentials", async () => {
    ctx = buildApp();
    const ok = await request(ctx.app).get("/api/health").set("Origin", ALLOWED_ORIGIN);
    expect(ok.headers["access-control-allow-origin"]).toBe(ALLOWED_ORIGIN);
    expect(ok.headers["access-control-allow-credentials"]).toBeUndefined();
    const ko = await request(ctx.app).get("/api/health").set("Origin", "https://evil.example");
    expect(ko.headers["access-control-allow-origin"]).toBeUndefined();
  });

  it("CSP v1.8.1 : aucune source Google Fonts (polices auto-hébergées)", async () => {
    ctx = buildApp();
    const csp = String((await request(ctx.app).get("/api/health")).headers["content-security-policy"] ?? "");
    expect(csp.length).toBeGreaterThan(0);
    expect(csp).not.toContain("fonts.googleapis.com");
    expect(csp).not.toContain("fonts.gstatic.com");
  });
});

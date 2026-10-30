import jwt from "jsonwebtoken";
import request from "supertest";
import { afterEach, describe, expect, it } from "vitest";
import {
  ADMIN_EMAIL,
  ADMIN_PASSWORD,
  ISO_RE,
  JWT_SECRET,
  bearer,
  buildApp,
  detailPaths,
  expectApiError,
  login,
} from "./helpers.js";

let ctx: ReturnType<typeof buildApp>;
afterEach(() => ctx?.cleanup());

describe("POST /api/auth/login", () => {
  it("200 : jeton JWT HS256 avec sub/role, expiresAt ISO", async () => {
    ctx = buildApp();
    const res = await request(ctx.app).post("/api/auth/login").send({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD });
    expect(res.status).toBe(200);
    expect(typeof res.body.token).toBe("string");
    expect(res.body.expiresAt).toMatch(ISO_RE);
    const decoded = jwt.verify(res.body.token, JWT_SECRET, { algorithms: ["HS256"] }) as jwt.JwtPayload;
    expect(decoded.sub).toBe(ADMIN_EMAIL);
    expect(decoded.role).toBe("admin");
    expect(decoded.exp).toBeDefined();
    expect(Math.abs(new Date(res.body.expiresAt).getTime() / 1000 - (decoded.exp as number))).toBeLessThanOrEqual(1);
    // 12h par défaut
    const ttl = (decoded.exp as number) - (decoded.iat as number);
    expect(ttl).toBe(12 * 3600);
  });

  it("e-mail insensible à la casse", async () => {
    ctx = buildApp();
    const res = await request(ctx.app)
      .post("/api/auth/login")
      .send({ email: ADMIN_EMAIL.toUpperCase(), password: ADMIN_PASSWORD });
    expect(res.status).toBe(200);
  });

  it("401 INVALID_CREDENTIALS, même message pour mauvais mdp et mauvais e-mail", async () => {
    ctx = buildApp();
    const badPwd = await request(ctx.app).post("/api/auth/login").send({ email: ADMIN_EMAIL, password: "faux" });
    const badEmail = await request(ctx.app)
      .post("/api/auth/login")
      .send({ email: "autre@ressane.test", password: ADMIN_PASSWORD });
    expectApiError(badPwd, 401, "INVALID_CREDENTIALS");
    expectApiError(badEmail, 401, "INVALID_CREDENTIALS");
    expect(badPwd.body.error.message).toBe("Identifiants incorrects.");
    expect(badEmail.body.error.message).toBe(badPwd.body.error.message);
    expect(badPwd.body.token).toBeUndefined();
  });

  it("400 VALIDATION_ERROR : e-mail invalide, mot de passe vide", async () => {
    ctx = buildApp();
    const res = await request(ctx.app).post("/api/auth/login").send({ email: "pas-un-email", password: "" });
    expectApiError(res, 400, "VALIDATION_ERROR");
    expect(detailPaths(res)).toEqual(expect.arrayContaining(["email", "password"]));
  });

  it("400 : mot de passe > 200 caractères", async () => {
    ctx = buildApp();
    const res = await request(ctx.app).post("/api/auth/login").send({ email: ADMIN_EMAIL, password: "a".repeat(201) });
    expectApiError(res, 400, "VALIDATION_ERROR");
  });

  it("429 RATE_LIMITED après N échecs ; les succès ne comptent pas", async () => {
    ctx = buildApp({ rateLimits: { login: { windowMs: 60_000, max: 2 } } });
    const fail = () => request(ctx.app).post("/api/auth/login").send({ email: ADMIN_EMAIL, password: "faux" });
    const ok = () => request(ctx.app).post("/api/auth/login").send({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD });
    expect((await fail()).status).toBe(401);
    expect((await ok()).status).toBe(200);
    expect((await ok()).status).toBe(200);
    expect((await fail()).status).toBe(401);
    const limited = await fail();
    expectApiError(limited, 429, "RATE_LIMITED");
    expect(limited.headers["retry-after"]).toBeDefined();
    expect(Object.keys(limited.headers).some((h) => h.startsWith("ratelimit"))).toBe(true);
  });
});

describe("GET /api/auth/me", () => {
  it("200 avec un jeton valide", async () => {
    ctx = buildApp();
    const token = await login(ctx.app);
    const res = await request(ctx.app).get("/api/auth/me").set(bearer(token));
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ authenticated: true, email: ADMIN_EMAIL, role: "admin" });
    expect(res.body.expiresAt).toMatch(ISO_RE);
  });

  it("401 UNAUTHORIZED sans jeton", async () => {
    ctx = buildApp();
    expectApiError(await request(ctx.app).get("/api/auth/me"), 401, "UNAUTHORIZED");
  });

  it("401 avec un jeton mal formé, signé avec un autre secret, expiré, ou alg none", async () => {
    ctx = buildApp();
    const wrongSecret = jwt.sign({ sub: ADMIN_EMAIL, role: "admin" }, "un-autre-secret-de-plus-de-32-caracteres!!", {
      expiresIn: "1h",
    });
    const expired = jwt.sign(
      { sub: ADMIN_EMAIL, role: "admin", iat: Math.floor(Date.now() / 1000) - 7200, exp: Math.floor(Date.now() / 1000) - 3600 },
      JWT_SECRET,
    );
    const header = Buffer.from(JSON.stringify({ alg: "none", typ: "JWT" })).toString("base64url");
    const payload = Buffer.from(JSON.stringify({ sub: ADMIN_EMAIL, role: "admin", exp: 9999999999 })).toString("base64url");
    const algNone = `${header}.${payload}.`;
    for (const t of ["abc.def.ghi", wrongSecret, expired, algNone]) {
      expectApiError(await request(ctx.app).get("/api/auth/me").set(bearer(t)), 401, "UNAUTHORIZED");
    }
    expectApiError(await request(ctx.app).get("/api/auth/me").set("Authorization", "Basic xyz"), 401, "UNAUTHORIZED");
  });

  it("401 avec un jeton valide mais rôle ≠ admin", async () => {
    ctx = buildApp();
    const t = jwt.sign({ sub: ADMIN_EMAIL, role: "user" }, JWT_SECRET, { expiresIn: "1h" });
    expectApiError(await request(ctx.app).get("/api/auth/me").set(bearer(t)), 401, "UNAUTHORIZED");
  });
});

describe("Routes admin sans jeton → 401", () => {
  const routes: [string, string][] = [
    ["post", "/api/projects"],
    ["put", "/api/projects/order"],
    ["put", "/api/projects/1"],
    ["delete", "/api/projects/1"],
    ["post", "/api/uploads"],
    ["post", "/api/blog/posts"],
    ["patch", "/api/blog/posts/1"],
    ["delete", "/api/blog/posts/1"],
    ["get", "/api/contact/messages"],
    ["patch", "/api/contact/messages/1"],
    ["delete", "/api/contact/messages/1"],
    ["get", "/api/prospects"],
    ["get", "/api/prospects/stats"],
    ["get", "/api/prospects/1"],
    ["post", "/api/prospects"],
    ["patch", "/api/prospects/1"],
    ["delete", "/api/prospects/1"],
  ];
  it.each(routes)("%s %s", async (method, url) => {
    ctx = buildApp();
    const agent = request(ctx.app) as unknown as Record<string, (u: string) => request.Test>;
    const res = await agent[method](url).send({});
    expectApiError(res, 401, "UNAUTHORIZED");
  });
});

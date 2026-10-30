import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import jwt from "jsonwebtoken";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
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
import { baseEnv } from "./env.js";
import { createApp } from "../../server/src/app.js";
import { loadConfig } from "../../server/src/config/env.js";
import { openDb } from "../../server/src/db/connection.js";
import { migrate } from "../../server/src/db/migrate.js";

/**
 * API v1.4.1 §2 — compte admin en base (amorcé dans createApp) : PATCH /api/auth/password et PATCH /api/auth/account.
 */

const NEW_PASSWORD = "Nouveau-Mot-De-Passe-2026";
/** Clé de config.rateLimits (API v1.4, PLAN §9). */
const ACCOUNT_LIMIT_KEY = "account";

let ctx: ReturnType<typeof buildApp>;
let token: string;
afterEach(() => ctx?.cleanup());

const me = (t: string) => request(ctx.app).get("/api/auth/me").set(bearer(t));
const changePassword = (t: string, body: unknown) => request(ctx.app).patch("/api/auth/password").set(bearer(t)).send(body as object);
const changeAccount = (t: string, body: unknown) => request(ctx.app).patch("/api/auth/account").set(bearer(t)).send(body as object);
const detail = (res: request.Response, path: string) =>
  (res.body.error?.details ?? []).find((d: { path: string }) => d.path === path)?.message as string | undefined;

describe(`PATCH /api/auth/password (v1.4)`, () => {
  beforeEach(async () => {
    ctx = buildApp();
    token = await login(ctx.app);
  });

  it("401 sans jeton / jeton invalide", async () => {
    expectApiError(await request(ctx.app).patch("/api/auth/password").send({ currentPassword: ADMIN_PASSWORD, newPassword: NEW_PASSWORD }), 401, "UNAUTHORIZED");
    expectApiError(await changePassword("pas.un.jwt", { currentPassword: ADMIN_PASSWORD, newPassword: NEW_PASSWORD }), 401, "UNAUTHORIZED");
  });

  it("200 : nouveau jeton valide, anciens jetons refusés, ancien mot de passe refusé au login", async () => {
    const otherDevice = await login(ctx.app);
    const res = await changePassword(token, { currentPassword: ADMIN_PASSWORD, newPassword: NEW_PASSWORD });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(typeof res.body.token).toBe("string");
    expect(res.body.expiresAt).toMatch(ISO_RE);
    expect(res.body.email).toBe(ADMIN_EMAIL);
    expect(res.body.token).not.toBe(token);

    expectApiError(await me(token), 401, "UNAUTHORIZED");
    expectApiError(await me(otherDevice), 401, "UNAUTHORIZED");
    expect((await me(res.body.token)).status).toBe(200);

    const oldLogin = await request(ctx.app).post("/api/auth/login").send({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD });
    expectApiError(oldLogin, 401, "INVALID_CREDENTIALS");
    const newLogin = await request(ctx.app).post("/api/auth/login").send({ email: ADMIN_EMAIL, password: NEW_PASSWORD });
    expect(newLogin.status).toBe(200);
  });

  it("jeton porte tv ; jeton sans tv = tv 0 : accepté puis refusé après un changement (v1.4.1)", async () => {
    const decoded = jwt.decode(token) as Record<string, unknown>;
    expect(decoded).toMatchObject({ sub: ADMIN_EMAIL, role: "admin", tv: 0 });
    const legacy = jwt.sign({ sub: ADMIN_EMAIL, role: "admin" }, JWT_SECRET, { algorithm: "HS256", expiresIn: "1h" });
    expect((await me(legacy)).status).toBe(200);
    const futureTv = jwt.sign({ sub: ADMIN_EMAIL, role: "admin", tv: 1 }, JWT_SECRET, { algorithm: "HS256", expiresIn: "1h" });
    expectApiError(await me(futureTv), 401, "UNAUTHORIZED");
    const wrongSub = jwt.sign({ sub: "intrus@ressane.test", role: "admin", tv: 0 }, JWT_SECRET, { algorithm: "HS256", expiresIn: "1h" });
    expectApiError(await me(wrongSub), 401, "UNAUTHORIZED");
    const upperSub = jwt.sign({ sub: ADMIN_EMAIL.toUpperCase(), role: "admin", tv: 0 }, JWT_SECRET, { algorithm: "HS256", expiresIn: "1h" });
    expect((await me(upperSub)).status).toBe(200); // sub insensible à la casse

    const res = await changePassword(token, { currentPassword: ADMIN_PASSWORD, newPassword: NEW_PASSWORD });
    expect(res.status).toBe(200);
    expect((jwt.decode(res.body.token) as Record<string, unknown>).tv).toBe(1);
    expectApiError(await me(legacy), 401, "UNAUTHORIZED");
  });

  it.each([
    ["11 caractères", "a".repeat(11), "Le mot de passe doit contenir au moins 12 caractères."],
    ["201 caractères", "a".repeat(201), "Le mot de passe ne doit pas dépasser 200 caractères."],
  ])("400 newPassword %s", async (_l, newPassword, message) => {
    const res = await changePassword(token, { currentPassword: ADMIN_PASSWORD, newPassword });
    expectApiError(res, 400, "VALIDATION_ERROR");
    expect(detail(res, "newPassword")).toBe(message);
    expect((await me(token)).status).toBe(200); // rien n'a changé
  });

  it("bornes acceptées : 12 caractères et 72 octets ASCII (v1.4.2)", async () => {
    const r12 = await changePassword(token, { currentPassword: ADMIN_PASSWORD, newPassword: "b".repeat(12) });
    expect(r12.status, JSON.stringify(r12.body)).toBe(200);
    const r72 = await changePassword(r12.body.token, { currentPassword: "b".repeat(12), newPassword: "c".repeat(72) });
    expect(r72.status, JSON.stringify(r72.body)).toBe(200);
    // Le login n'est pas soumis à la limite de 72 octets.
    expect((await request(ctx.app).post("/api/auth/login").send({ email: ADMIN_EMAIL, password: "c".repeat(72) })).status).toBe(200);
  });

  it.each([
    ["73 caractères ASCII", "d".repeat(73)],
    ["37 « é » (74 octets)", "é".repeat(37)],
    ["40 « é » (80 octets)", "é".repeat(40)],
    ["emojis (19 × 4 octets = 76)", "😀".repeat(19)],
  ])("400 newPassword > 72 octets UTF-8 : %s", async (_l, newPassword) => {
    const res = await changePassword(token, { currentPassword: ADMIN_PASSWORD, newPassword });
    expectApiError(res, 400, "VALIDATION_ERROR");
    expect(detail(res, "newPassword")).toBe(
      "Le mot de passe est trop long (72 caractères maximum, moins s'il contient des accents ou des emojis).",
    );
    expect((await me(token)).status).toBe(200);
  });

  it("36 « é » (72 octets) accepté", async () => {
    const res = await changePassword(token, { currentPassword: ADMIN_PASSWORD, newPassword: "é".repeat(36) });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
  });

  it("201 caractères : un seul détail, message « 200 caractères »", async () => {
    const res = await changePassword(token, { currentPassword: ADMIN_PASSWORD, newPassword: "a".repeat(201) });
    expectApiError(res, 400, "VALIDATION_ERROR");
    const msgs = res.body.error.details.filter((d: { path: string }) => d.path === "newPassword");
    expect(msgs).toHaveLength(1);
    expect(msgs[0].message).toBe("Le mot de passe ne doit pas dépasser 200 caractères.");
  });

  it("currentPassword long (> 72 octets) toujours accepté en entrée (1..200) : 400 « incorrect », pas « trop long »", async () => {
    const res = await changePassword(token, { currentPassword: "x".repeat(150), newPassword: NEW_PASSWORD });
    expectApiError(res, 400, "VALIDATION_ERROR");
    expect(detail(res, "currentPassword")).toBe("Mot de passe actuel incorrect.");
  });

  it("mauvais mot de passe actuel → 400 (pas 401), jeton toujours valide", async () => {
    const res = await changePassword(token, { currentPassword: "mauvais-mot-de-passe", newPassword: NEW_PASSWORD });
    expectApiError(res, 400, "VALIDATION_ERROR");
    expect(detail(res, "currentPassword")).toBe("Mot de passe actuel incorrect.");
    expect((await me(token)).status).toBe(200);
  });

  it("nouveau = actuel → 400", async () => {
    const res = await changePassword(token, { currentPassword: ADMIN_PASSWORD, newPassword: ADMIN_PASSWORD });
    expectApiError(res, 400, "VALIDATION_ERROR");
    expect(detail(res, "newPassword")).toBe("Le nouveau mot de passe doit être différent de l'actuel.");
  });

  it("400 champs manquants", async () => {
    const res = await changePassword(token, {});
    expectApiError(res, 400, "VALIDATION_ERROR");
    expect(detailPaths(res)).toEqual(expect.arrayContaining(["currentPassword", "newPassword"]));
  });
});

describe(`PATCH /api/auth/account (v1.4)`, () => {
  beforeEach(async () => {
    ctx = buildApp();
    token = await login(ctx.app);
  });

  it("200 : e-mail changé (minuscules), anciens jetons refusés, login avec le nouvel e-mail", async () => {
    const res = await changeAccount(token, { email: "  Nouveau.Admin@Ressane.TEST ", currentPassword: ADMIN_PASSWORD });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.email).toBe("nouveau.admin@ressane.test");
    expect(res.body.expiresAt).toMatch(ISO_RE);
    expectApiError(await me(token), 401, "UNAUTHORIZED");
    const meNew = await me(res.body.token);
    expect(meNew.status).toBe(200);
    expect(meNew.body.email).toBe("nouveau.admin@ressane.test");
    expectApiError(await request(ctx.app).post("/api/auth/login").send({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD }), 401, "INVALID_CREDENTIALS");
    expect((await request(ctx.app).post("/api/auth/login").send({ email: "NOUVEAU.admin@ressane.test", password: ADMIN_PASSWORD })).status).toBe(200);
  });

  it("400 e-mail invalide / identique (casse ignorée) / mot de passe actuel incorrect", async () => {
    const bad = await changeAccount(token, { email: "pas-un-email", currentPassword: ADMIN_PASSWORD });
    expectApiError(bad, 400, "VALIDATION_ERROR");
    expect(detail(bad, "email")).toBe("L'e-mail n'est pas valide.");

    const same = await changeAccount(token, { email: ADMIN_EMAIL.toUpperCase(), currentPassword: ADMIN_PASSWORD });
    expectApiError(same, 400, "VALIDATION_ERROR");
    expect(detail(same, "email")).toBe("Le nouvel e-mail est identique à l'actuel.");

    const wrong = await changeAccount(token, { email: "autre@ressane.test", currentPassword: "mauvais" });
    expectApiError(wrong, 400, "VALIDATION_ERROR");
    expect(detail(wrong, "currentPassword")).toBe("Mot de passe actuel incorrect.");
    expect((await me(token)).status).toBe(200);
  });
});

describe(`Rate-limit accountLimiter (partagé password/account, échecs seulement)`, () => {
  it("429 au 3e échec avec max=2 ; partagé entre les deux routes", async () => {
    ctx = buildApp({ rateLimits: { [ACCOUNT_LIMIT_KEY]: { windowMs: 60_000, max: 2 } } });
    token = await login(ctx.app);
    expect((await changePassword(token, { currentPassword: "mauvais", newPassword: NEW_PASSWORD })).status).toBe(400);
    expect((await changeAccount(token, { email: "x@ressane.test", currentPassword: "mauvais" })).status).toBe(400);
    const third = await changePassword(token, { currentPassword: "mauvais", newPassword: NEW_PASSWORD });
    expectApiError(third, 429, "RATE_LIMITED");
    expect(third.headers["retry-after"]).toBeDefined();
  });

  it("les succès ne comptent pas", async () => {
    ctx = buildApp({ rateLimits: { [ACCOUNT_LIMIT_KEY]: { windowMs: 60_000, max: 2 } } });
    let t = await login(ctx.app);
    const passwords = [ADMIN_PASSWORD, "pass-numero-1-xx", "pass-numero-2-xx", "pass-numero-3-xx"];
    for (let i = 1; i < passwords.length; i++) {
      const res = await changePassword(t, { currentPassword: passwords[i - 1], newPassword: passwords[i] });
      expect(res.status, JSON.stringify(res.body)).toBe(200);
      t = res.body.token;
    }
  });
});


/** App montée sur une base donnée (pour tester amorçage et persistance entre démarrages). */
function appOn(db: ReturnType<typeof openDb>, env: Record<string, string | undefined> = {}) {
  const config = loadConfig(baseEnv(env));
  return createApp({ config, db });
}
const loginWith = (app: Parameters<typeof request>[0], email: string, password: string) =>
  request(app).post("/api/auth/login").send({ email, password });

describe(`Amorçage du compte : env si table vide, puis la base fait foi`, () => {
  it("un second démarrage avec d'autres ADMIN_* n'écrase pas le compte en base", async () => {
    const db = openDb(":memory:");
    migrate(db);
    try {
      const app1 = appOn(db);
      const t = (await loginWith(app1, ADMIN_EMAIL, ADMIN_PASSWORD)).body.token as string;
      expect(t).toBeTruthy();
      const changed = await request(app1).patch("/api/auth/password").set(bearer(t)).send({ currentPassword: ADMIN_PASSWORD, newPassword: NEW_PASSWORD });
      expect(changed.status, JSON.stringify(changed.body)).toBe(200);

      const app2 = appOn(db, { ADMIN_EMAIL: "autre@ressane.test", ADMIN_PASSWORD: "Autre-Mot-De-Passe-99" });
      expectApiError(await loginWith(app2, "autre@ressane.test", "Autre-Mot-De-Passe-99"), 401, "INVALID_CREDENTIALS");
      expectApiError(await loginWith(app2, ADMIN_EMAIL, ADMIN_PASSWORD), 401, "INVALID_CREDENTIALS");
      expect((await loginWith(app2, ADMIN_EMAIL, NEW_PASSWORD)).status).toBe(200);
    } finally {
      db.close();
    }
  });

  it("le mot de passe en clair n'est jamais stocké (hash bcrypt en base)", async () => {
    const db = openDb(":memory:");
    migrate(db);
    try {
      const app = appOn(db);
      expect((await loginWith(app, ADMIN_EMAIL, ADMIN_PASSWORD)).status).toBe(200);
      const row = db.prepare("SELECT * FROM admin_account WHERE id = 1").get() as Record<string, unknown>;
      expect(String(row.password_hash)).toMatch(/^\$2[aby]\$\d{2}\$/);
      expect(JSON.stringify(row)).not.toContain(ADMIN_PASSWORD);
    } finally {
      db.close();
    }
  });
});

describe(`npm run reset-admin`, () => {
  it("réécrit le compte depuis l'env et invalide les jetons existants", async () => {
    const rootDir = fileURLToPath(new URL("../..", import.meta.url));
    const dir = mkdtempSync(path.join(tmpdir(), "portfolio-reset-"));
    const dbPath = path.join(dir, "reset.db");
    const env = { DATABASE_PATH: dbPath, UPLOAD_DIR: path.join(dir, "uploads") };
    let db = openDb(dbPath);
    migrate(db);
    try {
      const app = appOn(db, env);
      const t = (await loginWith(app, ADMIN_EMAIL, ADMIN_PASSWORD)).body.token as string;
      const changed = await request(app).patch("/api/auth/account").set(bearer(t)).send({ email: "perdu@ressane.test", currentPassword: ADMIN_PASSWORD });
      expect(changed.status, JSON.stringify(changed.body)).toBe(200);
      const tokenAfterChange = changed.body.token as string;
      db.close();

      const run = spawnSync("npm", ["run", "reset-admin", "--silent"], {
        cwd: rootDir,
        env: { ...process.env, ...baseEnv(env), NODE_ENV: "test" } as NodeJS.ProcessEnv,
        encoding: "utf8",
        timeout: 60_000,
      });
      expect(run.status, `${run.stdout}\n${run.stderr}`).toBe(0);
      expect(`${run.stdout}${run.stderr}`).not.toContain(ADMIN_PASSWORD); // jamais de mot de passe dans les logs

      db = openDb(dbPath);
      const app2 = appOn(db, env);
      expectApiError(await request(app2).get("/api/auth/me").set(bearer(tokenAfterChange)), 401, "UNAUTHORIZED");
      expectApiError(await loginWith(app2, "perdu@ressane.test", ADMIN_PASSWORD), 401, "INVALID_CREDENTIALS");
      expect((await loginWith(app2, ADMIN_EMAIL, ADMIN_PASSWORD)).status).toBe(200);
    } finally {
      db.close();
      rmSync(dir, { recursive: true, force: true });
    }
  }, 90_000);
});

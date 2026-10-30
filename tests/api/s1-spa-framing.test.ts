import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../../server/src/app.js";
import { loadConfig } from "../../server/src/config/env.js";
import { openDb } from "../../server/src/db/connection.js";
import { migrate } from "../../server/src/db/migrate.js";

/** Audit S1 n° 2 — /assets et /uploads : 404 sans repli SPA ; SPA toujours frame-ancestors 'none' + DENY. */

let root: string;
let app: ReturnType<typeof createApp>;

beforeAll(() => {
  root = mkdtempSync(path.join(tmpdir(), "s1-spa-"));
  const clientDist = path.join(root, "dist");
  const uploadDir = path.join(root, "uploads");
  mkdirSync(path.join(clientDist, "assets"), { recursive: true });
  mkdirSync(uploadDir);
  writeFileSync(path.join(clientDist, "index.html"), "<!doctype html><title>SPA</title>");
  writeFileSync(path.join(clientDist, "favicon.svg"), "<svg xmlns='http://www.w3.org/2000/svg'/>");
  writeFileSync(path.join(clientDist, "assets", "app.js"), "console.log(1)");
  writeFileSync(path.join(uploadDir, "cv.pdf"), "%PDF-1.4");
  const config = loadConfig({
    NODE_ENV: "test",
    PORT: "3999",
    CORS_ORIGIN: "https://ressane.fr",
    JWT_SECRET: "test-secret-0123456789abcdef0123456789abcdef",
    ADMIN_EMAIL: "admin@ressane.test",
    ADMIN_PASSWORD: "MotDePasseDeTest-123",
    DATABASE_PATH: ":memory:",
    UPLOAD_DIR: uploadDir,
    SERVE_CLIENT: "true",
    MAIL_ENABLED: "false",
    BCRYPT_COST: "4",
  });
  config.uploadDir = uploadDir;
  const db = openDb(":memory:");
  migrate(db);
  app = createApp({ config, db, clientDist, mailer: { enabled: false, send: async () => {} } as never });
});
afterAll(() => rmSync(root, { recursive: true, force: true }));

const frameAncestors = (res: request.Response) => /frame-ancestors ([^;]+)/.exec(res.headers["content-security-policy"] ?? "")?.[1];

function expectDenied(res: request.Response) {
  expect(frameAncestors(res)).toBe("'none'");
  expect(res.headers["x-frame-options"]).toBe("DENY");
}

describe("S1 — chemins inexistants sous /assets et /uploads", () => {
  it.each(["/assets/nope.js", "/assets/sub/nope.css", "/assets/", "/assets", "/ASSETS/nope.js", "/uploads/nope.png", "/uploads/", "/uploads/sub/x.pdf"])(
    "GET %s → 404 JSON, pas la SPA, frame-ancestors 'none' + DENY",
    async (url) => {
      const res = await request(app).get(url);
      expect(res.status).toBe(404);
      expect(res.headers["content-type"]).toMatch(/application\/json/);
      expect(res.body.error?.code).toBe("NOT_FOUND");
      expect(res.text).not.toContain("<title>SPA</title>");
      expectDenied(res);
    },
  );

  it("HEAD /assets/nope.js → 404", async () => {
    const res = await request(app).head("/assets/nope.js");
    expect(res.status).toBe(404);
    expectDenied(res);
  });
});

describe("S1 — fichiers existants : cadrables par le portfolio seul", () => {
  it.each(["/assets/app.js", "/uploads/cv.pdf"])("GET %s → 200, frame-ancestors 'self' + SAMEORIGIN", async (url) => {
    const res = await request(app).get(url);
    expect(res.status).toBe(200);
    expect(frameAncestors(res)).toBe("'self'");
    expect(res.headers["x-frame-options"]).toBe("SAMEORIGIN");
  });
});

describe("S1 — SPA et fichiers du client : jamais cadrables", () => {
  it.each(["/", "/blog/un-article", "/admin", "/assetsx", "/uploadsx/y"])("GET %s → SPA, frame-ancestors 'none' + DENY", async (url) => {
    const res = await request(app).get(url);
    expect(res.status).toBe(200);
    expect(res.text).toContain("<title>SPA</title>");
    expectDenied(res);
  });

  it("GET /favicon.svg → 200, frame-ancestors 'none' + DENY", async () => {
    const res = await request(app).get("/favicon.svg");
    expect(res.status).toBe(200);
    expectDenied(res);
  });

  it("route API inconnue → 404 JSON, frame-ancestors 'none'", async () => {
    const res = await request(app).get("/api/nope");
    expect(res.status).toBe(404);
    expectDenied(res);
  });
});

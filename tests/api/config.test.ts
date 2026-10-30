import { describe, expect, it } from "vitest";
import { loadConfig } from "../../server/src/config/env.js";
import { baseEnv } from "./env.js";

function errorOf(fn: () => unknown): Error {
  try {
    fn();
  } catch (err) {
    return err as Error;
  }
  throw new Error("loadConfig aurait dû lever une erreur");
}

describe("loadConfig(env)", () => {
  it("accepte un env minimal valide et applique les défauts", () => {
    const config = loadConfig({
      CORS_ORIGIN: "http://localhost:5173",
      JWT_SECRET: "x".repeat(32),
      ADMIN_EMAIL: "admin@ressane.fr",
      ADMIN_PASSWORD: "dev",
    });
    expect(config.port).toBe(3001);
    expect(config.jwtExpiresIn).toBe("12h");
    expect(config.timezone).toBe("Europe/Paris");
    expect(config.serveClient).toBe(false);
    expect(config.uploadMaxBytes).toBe(5 * 1024 * 1024);
    expect(config.corsOrigins).toEqual(["http://localhost:5173"]);
    expect(config.admin.email).toBe("admin@ressane.fr");
    expect(config.rateLimits.login.max).toBe(5);
    expect(config.rateLimits.contact.max).toBe(5);
    expect(config.rateLimits.contact.windowMs).toBe(10 * 60 * 1000); // 5 / 10 min (API.md v1.2 §5)
    expect(config.rateLimits.login.windowMs).toBe(15 * 60 * 1000);
    expect(config.rateLimits.upload.max).toBe(30);
    expect(config.rateLimits.global.max).toBe(300);
  });

  it("ne lit pas process.env (seulement l'objet fourni)", () => {
    const saved = process.env.JWT_SECRET;
    process.env.JWT_SECRET = "y".repeat(40);
    try {
      expect(() => loadConfig({ CORS_ORIGIN: "http://a.fr", ADMIN_EMAIL: "a@b.fr", ADMIN_PASSWORD: "p" })).toThrow();
    } finally {
      if (saved === undefined) delete process.env.JWT_SECRET;
      else process.env.JWT_SECRET = saved;
    }
  });

  it("env vide : erreur listant TOUTES les variables requises manquantes", () => {
    const err = errorOf(() => loadConfig({}));
    expect(err.message).toMatch(/CORS_ORIGIN/);
    expect(err.message).toMatch(/JWT_SECRET/);
    expect(err.message).toMatch(/ADMIN_EMAIL/);
    expect(err.message).toMatch(/ADMIN_PASSWORD/);
  });

  it("JWT_SECRET < 32 caractères refusé", () => {
    const err = errorOf(() => loadConfig(baseEnv({ JWT_SECRET: "court" })));
    expect(err.message).toMatch(/JWT_SECRET/);
  });

  it("ni ADMIN_PASSWORD_HASH ni ADMIN_PASSWORD → refusé", () => {
    const err = errorOf(() => loadConfig(baseEnv({ ADMIN_PASSWORD: undefined, ADMIN_PASSWORD_HASH: undefined })));
    expect(err.message).toMatch(/ADMIN_PASSWORD/);
  });

  it("ADMIN_PASSWORD (clair) refusé en production", () => {
    const err = errorOf(() =>
      loadConfig(baseEnv({ NODE_ENV: "production", ADMIN_PASSWORD: "clair", ADMIN_PASSWORD_HASH: undefined })),
    );
    expect(err.message).toMatch(/ADMIN_PASSWORD/);
  });

  it("production avec un hash bcrypt → accepté", () => {
    const config = loadConfig(
      baseEnv({
        NODE_ENV: "production",
        BCRYPT_COST: undefined,
        ADMIN_PASSWORD: undefined,
        ADMIN_PASSWORD_HASH: "$2a$10$CwTycUXWue0Thq9StjUM0uJ8.Qh4ZQ8Fo1Fz5Yqk5j9bH2L1n2V3e",
      }),
    );
    expect(config.nodeEnv).toBe("production");
  });

  it("booléens true/false/1/0, nombres convertis, CORS en liste", () => {
    const a = loadConfig(baseEnv({ SERVE_CLIENT: "1", MAIL_ENABLED: "0", PORT: "4000", UPLOAD_MAX_MB: "2", CORS_ORIGIN: "https://a.fr, https://b.fr" }));
    expect(a.serveClient).toBe(true);
    expect(a.mail.enabled).toBe(false);
    expect(a.port).toBe(4000);
    expect(a.uploadMaxBytes).toBe(2 * 1024 * 1024);
    expect(a.corsOrigins).toEqual(["https://a.fr", "https://b.fr"]);
    const b = loadConfig(baseEnv({ SERVE_CLIENT: "true", MAIL_ENABLED: "false" }));
    expect(b.serveClient).toBe(true);
    expect(b.mail.enabled).toBe(false);
  });

  it("valeurs invalides refusées (PORT, NODE_ENV, booléen)", () => {
    expect(() => loadConfig(baseEnv({ PORT: "abc" }))).toThrow(/PORT/);
    expect(() => loadConfig(baseEnv({ NODE_ENV: "staging" }))).toThrow(/NODE_ENV/);
    expect(() => loadConfig(baseEnv({ SERVE_CLIENT: "peut-être" }))).toThrow(/SERVE_CLIENT/);
  });

  it("BCRYPT_COST : défaut 12 ; 4..15 en test ; < 10 refusé hors test ; hors bornes refusé", () => {
    const minimal = { CORS_ORIGIN: "http://localhost:5173", JWT_SECRET: "x".repeat(32), ADMIN_EMAIL: "a@b.fr", ADMIN_PASSWORD: "dev" };
    expect(loadConfig(minimal).auth.bcryptCost).toBe(12);
    expect(loadConfig(baseEnv({ BCRYPT_COST: undefined })).auth.bcryptCost).toBe(12);
    expect(loadConfig(baseEnv({ BCRYPT_COST: "4" })).auth.bcryptCost).toBe(4);
    expect(loadConfig(baseEnv({ BCRYPT_COST: "15" })).auth.bcryptCost).toBe(15);
    expect(loadConfig(baseEnv({ NODE_ENV: "development", BCRYPT_COST: "10" })).auth.bcryptCost).toBe(10);
    for (const env of [
      baseEnv({ NODE_ENV: "development", BCRYPT_COST: "4" }),
      baseEnv({ NODE_ENV: "development", BCRYPT_COST: "9" }),
      baseEnv({ BCRYPT_COST: "3" }),
      baseEnv({ BCRYPT_COST: "16" }),
      baseEnv({ BCRYPT_COST: "abc" }),
      baseEnv({ BCRYPT_COST: "4.5" }),
    ]) {
      const err = errorOf(() => loadConfig(env));
      expect(err.name, `BCRYPT_COST=${env.BCRYPT_COST} NODE_ENV=${env.NODE_ENV}`).toBe("ConfigError");
      expect(err.message).toContain("BCRYPT_COST");
    }
  });
});

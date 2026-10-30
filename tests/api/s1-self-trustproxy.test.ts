import { describe, expect, it } from "vitest";
import { loadConfig } from "../../server/src/config/env.js";
import { createBrowserCheckService, type BrowserNet } from "../../server/src/services/browserCheck.service.js";

/** Audit S-16 (self avec point final / www.) et S-17 (TRUST_PROXY trop large refusé). */

describe("S-16 — self reconnu après normalisation de l'hôte", () => {
  const make = (origins: string[]) => {
    const lookups: string[] = [];
    const net: BrowserNet = {
      lookup: async (h) => (lookups.push(h), ["93.184.216.34"]),
      request: async () => ({ status: 200, headers: {}, body: "" }),
    };
    return { lookups, service: createBrowserCheckService({ net, portfolioOrigins: origins }) };
  };

  it.each(["https://audit.example./", "https://AUDIT.example../x", "https://www.audit.example/", "https://www.audit.example./"])(
    "%s → self, sans DNS ni requête",
    async (url) => {
      const { lookups, service } = make(["https://audit.example"]);
      const r = await service.check(url);
      expect(r.reason).toBe("self");
      expect(lookups).toEqual([]);
    },
  );

  it("origine configurée avec www. ou point final : l'apex est self", async () => {
    const { service } = make(["https://www.audit.example.", "http://localhost:5173"]);
    expect((await service.check("https://audit.example/")).reason).toBe("self");
  });

  it("redirection vers l'hôte avec point final → self", async () => {
    const net: BrowserNet = {
      lookup: async () => ["93.184.216.34"],
      request: async (r) =>
        r.host === "tiers.example" ? { status: 302, headers: { location: "https://audit.example./r" }, body: "" } : { status: 200, headers: {}, body: "" },
    };
    const service = createBrowserCheckService({ net, portfolioOrigins: ["https://audit.example"] });
    const r = await service.check("https://tiers.example/");
    expect(r.reason).toBe("self");
    expect(r.finalUrl).toBe("https://audit.example./r");
  });

  it("sous-domaine ou domaine voisin : pas self", async () => {
    const { service } = make(["https://audit.example"]);
    expect((await service.check("https://blog.audit.example/")).reason).toBe("ok");
    expect((await service.check("https://audit.example.com/")).reason).toBe("ok");
  });
});

describe("S-17 — TRUST_PROXY : plages trop larges refusées", () => {
  const env = (TRUST_PROXY: string) => ({
    NODE_ENV: "test",
    CORS_ORIGIN: "https://ressane.fr",
    JWT_SECRET: "test-secret-0123456789abcdef0123456789abcdef",
    ADMIN_EMAIL: "admin@ressane.test",
    ADMIN_PASSWORD: "MotDePasseDeTest-123",
    DATABASE_PATH: ":memory:",
    MAIL_ENABLED: "false",
    TRUST_PROXY,
  });

  it.each(["0.0.0.0/0", "10.0.0.0/7", "2000::/15", "1.0.0.0/1", "::/0", "2000::/3", "fc00::/15", "::ffff:0.0.0.0/96", "::ffff:10.0.0.0/103", "loopback,0.0.0.0/0"])(
    "%s → refusé au démarrage",
    (v) => {
      expect(() => loadConfig(env(v))).toThrow(/TRUST_PROXY/);
    },
  );

  it.each(["10.0.0.0/8", "172.16.0.0/12", "127.0.0.1/32", "127.0.0.1", "fd00::/16", "2000::/16", "2001:db8::/32", "::1/128", "::ffff:10.0.0.0/104", "loopback,10.0.0.0/8", "1"])(
    "%s → accepté",
    (v) => {
      expect(loadConfig(env(v)).trustProxy).toBe(/^\d+$/.test(v) ? Number(v) : v);
    },
  );
});

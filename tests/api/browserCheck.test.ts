import request from "supertest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { baseEnv } from "./env.js";
import { loadConfig } from "../../server/src/config/env.js";
import { buildApp, expectApiError, type BrowserNetRequest, type BrowserNetResponse } from "./helpers.js";

/**
 * Q27 — API v1.9 §6 nonies : GET /api/browser/check (vérification d'intégrabilité, anti-SSRF).
 * `browserNet` est TOUJOURS mocké : aucun DNS ni aucune requête réelle.
 */

const PUBLIC_IP = "93.184.216.34";
type Dns = Record<string, string[] | Error | (() => string[])>;
type Responder = (r: BrowserNetRequest) => BrowserNetResponse | Promise<BrowserNetResponse>;

let ctx: ReturnType<typeof buildApp>;
afterEach(() => {
  ctx?.cleanup();
  vi.useRealTimers();
});

/** Réseau factice : DNS par hôte (défaut : IP publique) et réponse par requête (défaut : 200 sans en-tête). */
function fakeNet(dns: Dns = {}, respond: Responder = () => ({ status: 200, headers: {}, body: "" })) {
  const lookups: string[] = [];
  const requests: BrowserNetRequest[] = [];
  const browserNet = {
    async lookup(host: string) {
      lookups.push(host);
      const v = dns[host] ?? [PUBLIC_IP];
      if (v instanceof Error) throw v;
      return typeof v === "function" ? v() : v;
    },
    async request(r: BrowserNetRequest) {
      requests.push({ ...r });
      return respond(r);
    },
  };
  return { lookups, requests, browserNet };
}

function setup(dns?: Dns, respond?: Responder, extra: Parameters<typeof buildApp>[0] = {}) {
  const net = fakeNet(dns, respond);
  ctx = buildApp({ ...extra, browserNet: net.browserNet });
  return net;
}
const check = (url?: string) => request(ctx.app).get("/api/browser/check").query(url === undefined ? {} : { url });

const KEYS = ["embeddable", "finalUrl", "reason", "status", "title", "url"];

describe("GET /api/browser/check — entrée", () => {
  it.each([
    ["url absente", undefined],
    ["pas une URL", "pas une url"],
    ["http:", "http://example.com/"],
    ["ftp:", "ftp://example.com/"],
    ["javascript:", "javascript:alert(1)"],
    ["port 8443", "https://example.com:8443/"],
    ["port 80", "https://example.com:80/"],
    ["identifiant user@", "https://user@example.com/"],
    ["identifiants user:pass@", "https://user:pass@example.com/"],
    ["> 2000 caractères", `https://example.com/${"a".repeat(2000)}`],
    ["IPv4 décimale entière", "https://2130706433/"],
    ["IPv4 hexadécimale", "https://0x7f.0.0.1/"],
    ["IPv4 octale", "https://0177.0.0.1/"],
    ["IPv4 abrégée", "https://127.1/"],
    ["IPv6 avec zone", "https://[fe80::1%25en0]/"],
  ])("%s → 400 VALIDATION_ERROR, aucun accès réseau", async (_l, url) => {
    const net = setup();
    const res = await check(url);
    expectApiError(res, 400, "VALIDATION_ERROR");
    expect(net.lookups).toEqual([]);
    expect(net.requests).toEqual([]);
  });

  it("https, port 443 explicite → 200 ; forme exacte de la réponse", async () => {
    setup();
    const res = await check("https://example.com:443/");
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(Object.keys(res.body).sort()).toEqual(KEYS);
    expect(res.body).toMatchObject({ embeddable: true, reason: "ok", status: 200 });
    expect(res.body.url).toMatch(/^https:\/\/example\.com\/?$/);
  });
});

describe("SSRF : adresses refusées (blocked-address, jamais de requête)", () => {
  const blocked = [
    "0.1.2.3", "10.1.2.3", "100.64.0.1", "100.127.255.254", "127.0.0.1", "127.255.0.1",
    "169.254.169.254", "169.254.1.1", "172.16.0.1", "172.31.255.255", "192.0.0.8", "192.0.2.5",
    "192.168.1.1", "198.18.0.1", "198.19.255.1", "198.51.100.7", "203.0.113.9", "224.0.0.1",
    "239.255.255.250", "240.0.0.1", "255.255.255.255",
    "::", "::1", "fc00::1", "fd12:3456::1", "fe80::1", "ff02::1", "2001:db8::1",
    // IPv4 embarquées, vérifiées comme IPv4
    "::ffff:127.0.0.1", "::ffff:10.0.0.1", "::ffff:169.254.169.254", "::ffff:7f00:1",
    "64:ff9b::a00:1", "64:ff9b::7f00:1", "2002:a00:1::", "2002:c0a8:101::1",
    // Q31 (v1.9.1) : Teredo, discard, NAT64 local, IPv4 traduite, relais 6to4, 6to4 → 127.0.0.1
    "2001::1", "100::1", "64:ff9b:1::1", "::ffff:0:7f00:1", "192.88.99.1", "192.88.99.254", "2002:7f00:1::",
  ];
  it.each(blocked)("DNS → %s : blocked-address", async (ip) => {
    const net = setup({ "cible.example": [ip] });
    const res = await check("https://cible.example/");
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body).toMatchObject({ embeddable: false, reason: "blocked-address" });
    expect(net.requests, `aucune requête vers ${ip}`).toEqual([]);
  });

  const allowed = ["8.8.8.8", "1.1.1.1", "100.63.255.255", "100.128.0.1", "172.15.255.255", "172.32.0.1", "192.0.1.1", "198.20.0.1", "2606:4700:4700::1111", "::ffff:8.8.8.8", "64:ff9b::808:808", "2002:808:808::", "2a00:1450:4007:80e::200e" /* Q31 : 2a00::/12 public */];
  it.each(allowed)("DNS → %s (publique) : requête épinglée sur cette IP", async (ip) => {
    const net = setup({ "cible.example": [ip] });
    const res = await check("https://cible.example/");
    expect(res.body, JSON.stringify(res.body)).toMatchObject({ embeddable: true, reason: "ok" });
    expect(net.requests.length).toBeGreaterThan(0);
    for (const r of net.requests) expect(r).toMatchObject({ ip, host: "cible.example" });
  });

  it("hôte résolvant vers une IP publique ET une privée → blocked-address (une seule suffit)", async () => {
    for (const ips of [[PUBLIC_IP, "10.0.0.5"], ["10.0.0.5", PUBLIC_IP], [PUBLIC_IP, "::1"]]) {
      const net = setup({ "mixte.example": ips });
      const res = await check("https://mixte.example/");
      expect(res.body, JSON.stringify(ips)).toMatchObject({ embeddable: false, reason: "blocked-address" });
      expect(net.requests).toEqual([]);
      ctx.cleanup();
    }
  });

  it.each([
    ["https://127.0.0.1/"],
    ["https://169.254.169.254/latest/meta-data/"],
    ["https://10.0.0.1/"],
    ["https://[::1]/"],
    ["https://[::ffff:10.0.0.1]/"],
    ["https://[::ffff:169.254.169.254]/"],
  ])("IP littérale non publique %s → blocked-address", async (url) => {
    const net = setup();
    const res = await check(url);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body, JSON.stringify(res.body)).toMatchObject({ embeddable: false, reason: "blocked-address" });
    expect(net.requests).toEqual([]);
  });

  it("IP littérale publique acceptée (v4 et v6) : requête sur cette IP", async () => {
    let net = setup();
    expect((await check("https://8.8.8.8/")).body).toMatchObject({ embeddable: true, reason: "ok" });
    expect(net.requests[0].ip).toBe("8.8.8.8");
    ctx.cleanup();
    net = setup();
    expect((await check("https://[2606:4700:4700::1111]/")).body).toMatchObject({ embeddable: true, reason: "ok" });
    expect(net.requests[0].ip).toBe("2606:4700:4700::1111");
  });

  it("DNS en échec → unreachable", async () => {
    const net = setup({ "absent.example": Object.assign(new Error("getaddrinfo ENOTFOUND absent.example"), { code: "ENOTFOUND" }) });
    const res = await check("https://absent.example/");
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ embeddable: false, reason: "unreachable" });
    expect(net.requests).toEqual([]);
  });
});

describe("Anti-rebinding : une seule résolution, connexion épinglée", () => {
  it("2e lookup jamais appelé (HEAD 405 puis GET) ; toutes les requêtes sur l'IP validée, Host/SNI = nom d'hôte", async () => {
    let n = 0;
    const net = setup({ "rebind.example": () => (n++ === 0 ? [PUBLIC_IP] : ["127.0.0.1"]) }, (r) =>
      r.method === "HEAD" ? { status: 405, headers: {}, body: "" } : { status: 200, headers: { "content-type": "text/html" }, body: "<title>Ok</title>" },
    );
    const res = await check("https://rebind.example/page?x=1");
    expect(res.body).toMatchObject({ embeddable: true, reason: "ok" });
    expect(net.lookups.filter((h) => h === "rebind.example")).toHaveLength(1);
    expect(net.requests.map((r) => r.method)).toEqual(["HEAD", "GET"]);
    for (const r of net.requests) expect(r).toMatchObject({ ip: PUBLIC_IP, host: "rebind.example", path: "/page?x=1" });
  });
});

describe("Redirections (manuelles, ≤ 5, revérifiées)", () => {
  const chain = (n: number): Responder => (r) => {
    const i = Number(r.path.replace(/^\/r?/, "") || 0);
    return i < n ? { status: 302, headers: { location: `https://a.example/r${i + 1}` }, body: "" } : { status: 200, headers: {}, body: "" };
  };

  it("5 redirections → suivies, finalUrl = dernière URL", async () => {
    setup({}, chain(5));
    const res = await check("https://a.example/");
    expect(res.body, JSON.stringify(res.body)).toMatchObject({ embeddable: true, reason: "ok", finalUrl: "https://a.example/r5" });
  });

  it("6e redirection → too-many-redirects, jamais de 7e requête", async () => {
    const net = setup({}, chain(10));
    const res = await check("https://a.example/");
    expect(res.body).toMatchObject({ embeddable: false, reason: "too-many-redirects" });
    expect(new Set(net.requests.map((r) => r.path)).size).toBeLessThanOrEqual(6);
  });

  it("redirection vers un hôte privé → blocked-address, aucune requête vers lui", async () => {
    const net = setup({ "interne.example": ["10.0.0.7"] }, (r) =>
      r.host === "a.example" ? { status: 301, headers: { location: "https://interne.example/admin" }, body: "" } : { status: 200, headers: {}, body: "" },
    );
    const res = await check("https://a.example/");
    expect(res.body).toMatchObject({ embeddable: false, reason: "blocked-address" });
    expect(net.requests.filter((r) => r.host === "interne.example" || r.ip === "10.0.0.7")).toEqual([]);
  });

  it("redirection vers 169.254.169.254 (littérale) → blocked-address", async () => {
    const net = setup({}, (r) => (r.ip === PUBLIC_IP ? { status: 302, headers: { location: "https://169.254.169.254/latest/meta-data/" }, body: "" } : { status: 200, headers: {}, body: "" }));
    const res = await check("https://a.example/");
    expect(res.body).toMatchObject({ embeddable: false, reason: "blocked-address" });
    expect(net.requests.filter((r) => r.ip !== PUBLIC_IP)).toEqual([]);
  });

  it("Location relative résolue sur l'URL courante", async () => {
    const net = setup({}, (r) => (r.path === "/a/b" ? { status: 302, headers: { location: "../c?d=1" }, body: "" } : { status: 200, headers: {}, body: "" }));
    const res = await check("https://a.example/a/b");
    expect(res.body).toMatchObject({ embeddable: true, finalUrl: "https://a.example/c?d=1" });
    expect(net.requests.map((r) => r.path)).toContain("/c?d=1");
  });

  it("redirection vers http: → not-https", async () => {
    const net = setup({}, (r) => (r.path === "/" ? { status: 302, headers: { location: "http://a.example/clair" }, body: "" } : { status: 200, headers: {}, body: "" }));
    const res = await check("https://a.example/");
    expect(res.body).toMatchObject({ embeddable: false, reason: "not-https" });
    expect(net.requests.every((r) => r.path === "/")).toBe(true);
  });

  it("redirection vers un port ≠ 443 → refusée (non intégrable), sans requête", async () => {
    const net = setup({}, (r) => (r.path === "/" ? { status: 302, headers: { location: "https://a.example:8443/x" }, body: "" } : { status: 200, headers: {}, body: "" }));
    const res = await check("https://a.example/");
    expect(res.body.embeddable).toBe(false);
    expect(net.requests.every((r) => r.path === "/")).toBe(true);
  });
});

describe("En-têtes : aucun cookie ni en-tête du visiteur transmis", () => {
  it("Cookie, Authorization, X-Forwarded-For, Referer, User-Agent du visiteur absents de la requête sortante", async () => {
    const net = setup();
    const res = await request(ctx.app)
      .get("/api/browser/check")
      .query({ url: "https://a.example/" })
      .set("Cookie", "session=SECRET-COOKIE-123")
      .set("Authorization", "Bearer SECRET-TOKEN-456")
      .set("X-Forwarded-For", "10.9.8.7")
      .set("Referer", "https://secret-referer.example/x")
      .set("User-Agent", "VisiteurUA/9.9");
    expect(res.status).toBe(200);
    const sent = JSON.stringify(net.requests);
    for (const secret of ["SECRET-COOKIE-123", "SECRET-TOKEN-456", "10.9.8.7", "secret-referer", "VisiteurUA"]) expect(sent).not.toContain(secret);
  });
});

describe("Décision d'intégrabilité", () => {
  it.each([
    ["aucun en-tête", {}, true, "ok"],
    ["X-Frame-Options: DENY", { "x-frame-options": "DENY" }, false, "x-frame-options"],
    ["X-Frame-Options: SAMEORIGIN", { "x-frame-options": "SAMEORIGIN" }, false, "x-frame-options"],
    ["X-Frame-Options: sameorigin (casse)", { "x-frame-options": "sameorigin" }, false, "x-frame-options"],
    ["X-Frame-Options: ALLOW-FROM", { "x-frame-options": "ALLOW-FROM https://ressane.fr" }, false, "x-frame-options"],
    ["frame-ancestors 'none'", { "content-security-policy": "default-src 'self'; frame-ancestors 'none'" }, false, "frame-ancestors"],
    ["frame-ancestors 'self'", { "content-security-policy": "frame-ancestors 'self'" }, false, "frame-ancestors"],
    ["frame-ancestors autre origine", { "content-security-policy": "frame-ancestors https://autre.example" }, false, "frame-ancestors"],
    ["frame-ancestors *", { "content-security-policy": "default-src 'self'; frame-ancestors *" }, true, "ok"],
    ["frame-ancestors https:", { "content-security-policy": "frame-ancestors https:" }, true, "ok"],
    ["frame-ancestors origine du portfolio", { "content-security-policy": "frame-ancestors 'self' https://ressane.fr" }, true, "ok"],
    ["CSP sans frame-ancestors", { "content-security-policy": "default-src 'self'; script-src 'self'" }, true, "ok"],
  ] as const)("%s → embeddable %s (%s)", async (_l, headers, embeddable, reason) => {
    setup({}, () => ({ status: 200, headers: { ...headers }, body: "" }));
    const res = await check("https://a.example/");
    expect(res.body, JSON.stringify(res.body)).toMatchObject({ embeddable, reason });
  });

  it("hôte = origine du portfolio (CORS_ORIGIN) → self, non intégrable", async () => {
    setup();
    const res = await check("https://ressane.fr/");
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ embeddable: false, reason: "self" });
  });

  it("erreur HTTP (404) → http-error, status 404", async () => {
    setup({}, () => ({ status: 404, headers: {}, body: "" }));
    const res = await check("https://a.example/absent");
    expect(res.body).toMatchObject({ reason: "http-error", status: 404 });
  });
});

describe("HEAD puis GET limité", () => {
  it("HEAD 200 → une seule requête HEAD, title null", async () => {
    const net = setup();
    const res = await check("https://a.example/");
    expect(net.requests.map((r) => r.method)).toEqual(["HEAD"]);
    expect(res.body.title).toBeNull();
  });

  it.each([405, 501])("HEAD %s → GET (≤ 64 Ko, délai ≤ 5 s), <title> extrait", async (code) => {
    const net = setup({}, (r) => (r.method === "HEAD" ? { status: code, headers: {}, body: "" } : { status: 200, headers: { "content-type": "text/html" }, body: "<html><head><title>Exemple Domaine</title></head></html>" }));
    const res = await check("https://a.example/");
    expect(net.requests.map((r) => r.method)).toEqual(["HEAD", "GET"]);
    const get = net.requests[1];
    expect(get.maxBytes).toBeGreaterThan(0);
    expect(get.maxBytes).toBeLessThanOrEqual(64 * 1024);
    for (const r of net.requests) expect(r.timeoutMs).toBeLessThanOrEqual(5000);
    expect(res.body).toMatchObject({ embeddable: true, title: "Exemple Domaine" });
  });

  it("HEAD en échec réseau → GET", async () => {
    const net = setup({}, (r) => {
      if (r.method === "HEAD") throw new Error("ECONNRESET");
      return { status: 200, headers: {}, body: "<title>Après GET</title>" };
    });
    const res = await check("https://a.example/");
    expect(net.requests.map((r) => r.method)).toEqual(["HEAD", "GET"]);
    expect(res.body.title).toBe("Après GET");
  });

  it("title : texte brut, entités décodées, espaces normalisés, tronqué à 200", async () => {
    const long = "Ab ".repeat(150);
    let raw = "<title>\n  Mon &amp; site   &lt;b&gt;  \t</title>";
    const responder: Responder = (r) => (r.method === "HEAD" ? { status: 405, headers: {}, body: "" } : { status: 200, headers: {}, body: raw });
    setup({}, responder);
    expect((await check("https://a.example/")).body.title).toBe("Mon & site <b>");
    ctx.cleanup();
    raw = `<title>${long}</title>`;
    setup({}, responder);
    const t = (await check("https://a.example/")).body.title as string;
    expect(t.length).toBeLessThanOrEqual(200);
    expect(long.trim().startsWith(t.trim())).toBe(true);
  });

  it("64 Ko max lus : un <title> au-delà de 64 Ko n'est pas utilisé", async () => {
    setup({}, (r) => (r.method === "HEAD" ? { status: 405, headers: {}, body: "" } : { status: 200, headers: {}, body: `<html>${" ".repeat(70 * 1024)}<title>Trop loin</title>` }));
    const res = await check("https://a.example/");
    expect(res.status).toBe(200);
    expect(res.body.title).toBeNull();
  });

  it("délai total 5 s : serveur muet → timeout en moins de 7 s", async () => {
    setup({}, () => new Promise<BrowserNetResponse>(() => {}));
    const t0 = Date.now();
    const res = await check("https://lent.example/");
    expect(Date.now() - t0).toBeLessThan(7000);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ embeddable: false, reason: "timeout" });
  }, 10_000);
});

describe("Cache 10 min et limiteur", () => {
  it("même URL (normalisée) → servie depuis le cache, sans DNS ni requête ; expirée après 10 min", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-10-28T10:00:00Z") });
    const net = setup();
    const first = await check("https://Example.com");
    expect(first.status).toBe(200);
    const [l, r] = [net.lookups.length, net.requests.length];
    const again = await check("https://example.com/#fragment");
    expect(again.body).toEqual(first.body);
    expect([net.lookups.length, net.requests.length], "2e appel servi par le cache").toEqual([l, r]);
    vi.setSystemTime(new Date("2026-10-28T10:10:01Z"));
    await check("https://example.com/");
    expect(net.requests.length, "cache expiré après 10 min").toBeGreaterThan(r);
  });

  it("résultat refusé (blocked-address) également mis en cache", async () => {
    const net = setup({ "prive.example": ["10.0.0.1"] });
    await check("https://prive.example/");
    const n = net.lookups.length;
    expect((await check("https://prive.example/")).body.reason).toBe("blocked-address");
    expect(net.lookups.length).toBe(n);
  });

  it("limiteur dédié : défaut 30 / min ; 31e appel → 429 RATE_LIMITED", async () => {
    const key = Object.keys(loadConfig(baseEnv()).rateLimits).find((k) => /browser/i.test(k));
    expect(key, "règle de limite browserCheck dans config.rateLimits").toBeTruthy();
    expect((loadConfig(baseEnv()).rateLimits as Record<string, { windowMs: number; max: number }>)[key!]).toEqual({ windowMs: 60_000, max: 30 });
    setup({}, undefined, { rateLimits: { [key!]: { windowMs: 60_000, max: 30 } } });
    for (let i = 0; i < 30; i++) expect((await check(`https://a.example/${i}`)).status).toBe(200);
    expectApiError(await check("https://a.example/31"), 429, "RATE_LIMITED");
  });
});

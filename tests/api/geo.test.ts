import request from "supertest";
import { afterEach, describe, expect, it } from "vitest";
import { loadConfig } from "../../server/src/config/env.js";
import { ALLOWED_ORIGIN, baseEnv, buildApp, expectApiError } from "./helpers.js";

/**
 * Q39 — API v1.11 §6 quattuordecies : `GET /api/geo/search?q=` (proxy Nominatim).
 * Nominatim est mocké via createApp({ geoFetch }) : aucun appel réseau réel.
 * Hôte fixe, format=jsonv2&limit=5&accept-language=fr, User-Agent identifié, 1 req/s global (file), cache 7 j par requête normalisée,
 * q 2..120, 502 UPSTREAM_UNAVAILABLE sans cache, limiteur `geo` 20/min/IP.
 * Durcissement S3 : redirect "error", corps ≤ 256 Ko, réponse revalidée (zod) → 502, file ≤ 20 et attente ≤ 5 s → 429, 1000/j, 403 FORBIDDEN_ORIGIN.
 * Non couvert ici (coût) : plafond de 1000 requêtes amont par jour (1 req/s réelle) et LRU de 5000 entrées.
 */
/** En-têtes d'un appel légitime depuis le portfolio (contrôle d'origine R-33). */
const SAME = { "Sec-Fetch-Site": "same-origin", Origin: ALLOWED_ORIGIN };

const DAY = 24 * 3600_000;
const UA = "ressane-portfolio/1.11 (+https://ressane.fr)";

type Call = { url: URL; headers: Record<string, string>; t: number; redirect?: RequestRedirect; signal: boolean };
const LYON = [
  { place_id: 1, name: "Lyon", display_name: "Lyon, Métropole de Lyon, Rhône, Auvergne-Rhône-Alpes, France", lat: "45.7578137", lon: "4.8320114", boundingbox: ["45.7073666", "45.8082628", "4.7718134", "4.8983774"], type: "city", addresstype: "city", importance: 0.8 },
  { place_id: 2, name: "Lyon", display_name: "Lyon, Iowa, États-Unis", lat: "41.1", lon: "-95.2", type: "village" },
];

function nominatim(opts: { status?: number; body?: unknown; throws?: boolean; delayMs?: number } = {}) {
  const calls: Call[] = [];
  const state = { ...opts };
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
    const h = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
    calls.push({ url, headers: Object.fromEntries(h.entries()), t: Date.now(), redirect: init?.redirect, signal: Boolean(init?.signal) });
    if (state.delayMs) await new Promise((r) => setTimeout(r, state.delayMs));
    if (state.throws) throw new TypeError("fetch failed (simulé)");
    return new Response(JSON.stringify(state.body ?? LYON), { status: state.status ?? 200, headers: { "Content-Type": "application/json" } });
  }) as typeof fetch;
  return { fetchImpl, calls, state };
}

let ctx: ReturnType<typeof buildApp>;
afterEach(() => ctx?.cleanup());
function setup(nm = nominatim(), opts: Parameters<typeof buildApp>[0] = {}) {
  const clock = { t: Date.now() };
  ctx = buildApp({ geoFetch: nm.fetchImpl, now: () => new Date(clock.t), ...opts });
  return { nm, clock };
}
const search = (q?: string, headers: Record<string, string> = {}) => {
  const r = request(ctx.app).get(q === undefined ? "/api/geo/search" : `/api/geo/search?q=${encodeURIComponent(q)}`);
  return r.set({ ...SAME, ...headers });
};

describe("réponse et appel amont", () => {
  it("200 { items } : name, displayName, lat/lng numériques, bbox [s, w, n, e] ou null, type ; aucun champ brut Nominatim", async () => {
    setup();
    const r = await search("Lyon");
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(Object.keys(r.body)).toEqual(["items"]);
    const [a, b] = r.body.items;
    expect(Object.keys(a).sort()).toEqual(["bbox", "displayName", "lat", "lng", "name", "type"]);
    expect(a).toEqual({ name: "Lyon", displayName: LYON[0].display_name, lat: 45.7578137, lng: 4.8320114, bbox: [45.7073666, 4.7718134, 45.8082628, 4.8983774], type: "city" });
    expect(b.bbox, "boundingbox absente → null").toBeNull();
    expect(r.text).not.toMatch(/place_id|boundingbox|display_name|importance/);
  });

  it("hôte fixe nominatim.openstreetmap.org/search, format=jsonv2, limit=5, accept-language=fr, q transmis ; User-Agent identifié", async () => {
    const { nm } = setup();
    await search("Place Bellecour");
    expect(nm.calls).toHaveLength(1);
    const { url, headers } = nm.calls[0];
    expect(url.protocol).toBe("https:");
    expect(url.host).toBe("nominatim.openstreetmap.org");
    expect(url.pathname).toBe("/search");
    expect(url.searchParams.get("format")).toBe("jsonv2");
    expect(url.searchParams.get("limit")).toBe("5");
    expect(url.searchParams.get("accept-language")).toBe("fr");
    expect(url.searchParams.get("q")?.toLowerCase()).toBe("place bellecour");
    expect(headers["user-agent"]).toBe(UA);
    expect(nm.calls[0].redirect, "redirect: \"error\" (S3)").toBe("error");
    expect(nm.calls[0].signal, "délai borné (AbortSignal)").toBe(true);
  });

  it("q ne peut pas détourner l'hôte ni injecter de paramètres (&, #, URL complète)", async () => {
    const { nm } = setup();
    for (const q of ["lyon&format=xml&limit=500", "https://evil.test/", "lyon#frag", "@evil.test"]) expect((await search(q)).status, q).toBe(200);
    for (const c of nm.calls) {
      expect(c.url.host).toBe("nominatim.openstreetmap.org");
      expect(c.url.searchParams.getAll("format")).toEqual(["jsonv2"]);
      expect(c.url.searchParams.getAll("limit")).toEqual(["5"]);
    }
  }, 15_000);

  it("plus de 5 résultats amont → 5 au plus ; lat/lon non numériques → ignorés ou 502 (revalidation zod), jamais 500", async () => {
    const many = Array.from({ length: 8 }, (_, i) => ({ ...LYON[0], place_id: i, name: `L${i}` }));
    setup(nominatim({ body: [...many, { name: "cassé", display_name: "x", lat: "abc", lon: "def", type: "x" }] }));
    const r = await search("lyon");
    expect([200, 502]).toContain(r.status);
    if (r.status === 502) return;
    expect(r.body.items.length).toBeLessThanOrEqual(5);
    for (const it of r.body.items) {
      expect(Number.isFinite(it.lat)).toBe(true);
      expect(Number.isFinite(it.lng)).toBe(true);
    }
  });

  it("aucun résultat → 200 { items: [] }", async () => {
    setup(nominatim({ body: [] }));
    const r = await search("zzzzzz");
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ items: [] });
  });
});

describe("validation de q (400)", () => {
  it.each([
    ["absent", undefined],
    ["vide", ""],
    ["1 caractère", "a"],
    ["121 caractères", "a".repeat(121)],
  ])("%s → 400 sans appel amont", async (_l, q) => {
    const { nm } = setup();
    expectApiError(await search(q), 400, "VALIDATION_ERROR");
    expect(nm.calls).toHaveLength(0);
  });

  it("bornes acceptées : 2 et 120 caractères", async () => {
    setup();
    expect((await search("ab")).status).toBe(200);
    expect((await search("b".repeat(120))).status).toBe(200);
  }, 15_000);

  it("q répété (?q=a&q=b) → 400 ou première valeur, jamais 500", async () => {
    setup();
    const r = await request(ctx.app).get("/api/geo/search?q=lyon&q=paris");
    expect([200, 400]).toContain(r.status);
  });
});

describe("cache 7 jours par requête normalisée", () => {
  it("même requête (casse, espaces) → un seul appel amont", async () => {
    const { nm } = setup();
    const a = await search("Lyon");
    const b = await search("  lyon ");
    const c = await search("LYON");
    for (const r of [a, b, c]) expect(r.status).toBe(200);
    expect(b.body).toEqual(a.body);
    expect(c.body).toEqual(a.body);
    expect(nm.calls).toHaveLength(1);
  });

  it("« saint  etienne » et « Saint Etienne » partagent l'entrée (espaces multiples réduits)", async () => {
    const { nm } = setup();
    await search("saint  etienne");
    await search("Saint Etienne");
    expect(nm.calls).toHaveLength(1);
  });

  it("encore servi à J+6 ; expiré après 7 jours → nouvel appel amont", async () => {
    const { nm, clock } = setup();
    await search("lyon");
    clock.t += 6 * DAY;
    await search("lyon");
    expect(nm.calls).toHaveLength(1);
    clock.t += DAY + 60_000;
    await search("lyon");
    expect(nm.calls).toHaveLength(2);
  });

  it("une réponse en erreur n'est pas mise en cache", async () => {
    const nm = nominatim({ status: 503 });
    setup(nm);
    expectApiError(await search("lyon"), 502, "UPSTREAM_UNAVAILABLE");
    nm.state.status = 200;
    const r = await search("lyon");
    expect(r.status).toBe(200);
    expect(r.body.items.length).toBeGreaterThan(0);
  }, 15_000);
});

describe("Nominatim indisponible → 502 UPSTREAM_UNAVAILABLE (pas de cache)", () => {
  it.each([
    ["erreur réseau", { throws: true }],
    ["HTTP 500", { status: 500 }],
    ["HTTP 429 amont", { status: 429 }],
    ["JSON invalide", { body: "<html>pas du json" }],
    ["schéma invalide (objet au lieu d'un tableau)", { body: { error: "x" } }],
    ["schéma invalide (lat absente)", { body: [{ name: "x", display_name: "x", lon: "1", type: "city" }] }],
    ["corps > 256 Ko", { body: [{ ...LYON[0], display_name: "x".repeat(300 * 1024) }] }],
  ] as const)("%s → 502", async (_l, o) => {
    const nm = nominatim(o as never);
    if (_l === "JSON invalide") {
      nm.fetchImpl = (async () => new Response("<html>pas du json", { status: 200, headers: { "Content-Type": "text/html" } })) as typeof fetch;
    }
    setup(nm);
    const r = await search("lyon");
    if (_l === "schéma invalide (lat absente)") {
      expect([200, 502], "élément invalide : écarté ou 502").toContain(r.status);
      if (r.status === 200) expect(r.body.items).toEqual([]);
      return;
    }
    expectApiError(r, 502, "UPSTREAM_UNAVAILABLE");
    expect(r.text).not.toMatch(/fetch failed|nominatim\.openstreetmap\.org|<html>/i);
  });

  it("requête déjà en cache : servie même si Nominatim tombe ensuite", async () => {
    const nm = nominatim();
    setup(nm);
    await search("lyon");
    nm.state.throws = true;
    expect((await search("lyon")).status).toBe(200);
  });
});

describe("politique d'usage : 1 requête/s au plus pour tout le serveur (file d'attente)", () => {
  it("3 requêtes distinctes simultanées → toutes 200, appels amont espacés d'au moins ~1 s", async () => {
    const { nm } = setup();
    const rs = await Promise.all(["lyon", "paris", "marseille"].map((q) => search(q)));
    for (const r of rs) expect(r.status).toBe(200);
    expect(nm.calls).toHaveLength(3);
    const ts = nm.calls.map((c) => c.t).sort((a, b) => a - b);
    expect(ts[1] - ts[0], "écart 1 → 2").toBeGreaterThanOrEqual(900);
    expect(ts[2] - ts[1], "écart 2 → 3").toBeGreaterThanOrEqual(900);
  }, 20_000);

  it("la file est globale (IP différentes, X-Forwarded-For) et les réponses en cache ne l'attendent pas", async () => {
    const { nm } = setup();
    await search("lyon");
    const t0 = Date.now();
    const [cached, fresh] = await Promise.all([search("lyon", { "X-Forwarded-For": "198.51.100.7" }), search("nice", { "X-Forwarded-For": "203.0.113.9" })]);
    expect(cached.status).toBe(200);
    expect(fresh.status).toBe(200);
    expect(nm.calls).toHaveLength(2);
    expect(nm.calls[1].t - nm.calls[0].t).toBeGreaterThanOrEqual(900);
    expect(Date.now() - t0).toBeLessThan(10_000);
  }, 20_000);
});

describe("S3 : file bornée (20) et attente ≤ 5 s → 429", () => {
  it("rafale de requêtes distinctes simultanées : celles qui attendraient > 5 s → 429 + Retry-After, jamais d'attente infinie", async () => {
    const { nm } = setup();
    const t0 = Date.now();
    const qs = Array.from({ length: 10 }, (_, i) => `ville${i}`);
    const rs = await Promise.all(qs.map((q) => search(q)));
    const ok = rs.filter((r) => r.status === 200).length;
    const limited = rs.filter((r) => r.status === 429);
    expect(ok + limited.length).toBe(10);
    expect(ok, "au plus ~6 requêtes servies en ≤ 5 s à 1 req/s").toBeLessThanOrEqual(7);
    expect(limited.length).toBeGreaterThan(0);
    for (const r of limited) {
      expectApiError(r, 429, "RATE_LIMITED");
      expect(r.headers["retry-after"]).toBeDefined();
    }
    expect(nm.calls.length).toBe(ok);
    expect(Date.now() - t0, "aucune requête n'attend plus de ~5 s").toBeLessThan(8_000);
  }, 20_000);

  it("plus de 20 requêtes en file → 429 immédiats pour l'excédent", async () => {
    setup(nominatim({ delayMs: 0 }));
    const t0 = Date.now();
    const rs = await Promise.all(Array.from({ length: 25 }, (_, i) => search(`file${i}`)));
    expect(rs.filter((r) => r.status === 429).length).toBeGreaterThanOrEqual(5);
    expect(Date.now() - t0).toBeLessThan(8_000);
  }, 20_000);
});

describe("S3 : contrôle d'origine → 403 FORBIDDEN_ORIGIN, sans appel amont", () => {
  it.each([
    ["Sec-Fetch-Site cross-site", { "Sec-Fetch-Site": "cross-site", Origin: ALLOWED_ORIGIN }],
    ["Sec-Fetch-Site same-site", { "Sec-Fetch-Site": "same-site" }],
    ["Origin étrangère", { "Sec-Fetch-Site": "same-origin", Origin: "https://evil.test" }],
    ["Origin étrangère sans Sec-Fetch-Site", { "Sec-Fetch-Site": "", Origin: "https://evil.test" }],
  ])("%s → 403", async (_l, headers) => {
    const { nm } = setup();
    const r = await request(ctx.app).get("/api/geo/search?q=lyon").set(Object.fromEntries(Object.entries(headers).filter(([, v]) => v !== "")));
    expectApiError(r, 403, "FORBIDDEN_ORIGIN");
    expect(nm.calls).toHaveLength(0);
  });

  it("acceptés : same-origin, none (navigation directe), Origin autorisée ou https://ressane.fr", async () => {
    setup();
    for (const h of [{ "Sec-Fetch-Site": "same-origin" }, { "Sec-Fetch-Site": "none" }, { "Sec-Fetch-Site": "same-origin", Origin: "https://ressane.fr" }]) {
      const r = await request(ctx.app).get("/api/geo/search?q=lyon").set(h);
      expect(r.status, JSON.stringify(h)).toBe(200);
    }
  });
});

describe("limiteur geo", () => {
  it("429 RATE_LIMITED au-delà de la limite (en-têtes RateLimit et Retry-After), sans appel amont", async () => {
    const { nm } = setup(nominatim(), { rateLimits: { geo: { windowMs: 60_000, max: 2 }, global: { windowMs: 60_000, max: 1000 } } });
    expect((await search("lyon")).status).toBe(200);
    expect((await search("lyon")).status).toBe(200);
    const r = await search("lyon");
    expectApiError(r, 429, "RATE_LIMITED");
    expect(r.headers["retry-after"]).toBeDefined();
    expect(Object.keys(r.headers).some((h) => h.startsWith("ratelimit"))).toBe(true);
    expect(nm.calls).toHaveLength(1);
  });

  it("limite par défaut : 20 / min / IP", () => {
    expect((loadConfig(baseEnv()).rateLimits as Record<string, unknown>).geo).toEqual({ windowMs: 60_000, max: 20 });
  });

  it("route publique : aucun jeton requis", async () => {
    setup();
    expect((await search("lyon")).status).toBe(200);
  });
});

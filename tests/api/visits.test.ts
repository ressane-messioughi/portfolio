import { Writable } from "node:stream";
import pino from "pino";
import request from "supertest";
import { afterEach, describe, expect, it } from "vitest";
import { loadConfig } from "../../server/src/config/env.js";
import { ISO_RE, baseEnv, bearer, buildApp, detailPaths, expectApiError, login } from "./helpers.js";

/**
 * Q33 — API v1.10 §6 undecies : visites (mesure d'audience exemptée, CNIL).
 * Horloge simulée via createApp({ now }) : jour, sel quotidien, cache `summary` (60 s), durée max 24 h, conservation.
 */

const CHROME = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36";
const UA = {
  chrome: CHROME,
  safari: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
  firefox: "Mozilla/5.0 (Macintosh; Intel Mac OS X 14.0; rv:131.0) Gecko/20100101 Firefox/131.0",
  edge: `${CHROME} Edg/130.0.0.0`,
  opera: `${CHROME} OPR/114.0.0.0`,
  samsung: "Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0.0.0 Mobile Safari/537.36",
  other: "Lynx/2.9.0 libwww-FM/2.14",
} as const;
const ROBOTS = [
  "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
  "Mozilla/5.0 (compatible; bingbot/2.0)",
  "SomeCrawler/1.0",
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/130.0.0.0 Safari/537.36",
  "Mozilla/5.0 (Linux; Android 11; moto g power (2022)) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36 Chrome-Lighthouse",
  "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php) Spider",
  "Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots) link preview",
  "",
];
const VISIT_KEYS = ["browser", "createdAt", "day", "durationSec", "id", "ip", "label", "lang", "layout", "location", "path", "referrerHost", "visitor"];
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const DAY_MS = 24 * 3600_000;

let ctx: ReturnType<typeof buildApp>;
let auth: { Authorization: string };
let clock: Date;
afterEach(() => ctx?.cleanup());

/** Démarre à midi heure de Paris (aucun passage de minuit accidentel). */
async function setup(opts: Parameters<typeof buildApp>[0] = {}) {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date());
  clock = new Date(`${today}T10:00:00Z`);
  ctx = buildApp({ now: () => clock, ...opts });
  auth = bearer(await login(ctx.app));
}
const advance = (ms: number) => (clock = new Date(clock.getTime() + ms));
const parisDay = (d: Date = clock) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(d);

type Body = { path?: string; referrer?: string | null; layout?: string; lang?: string | null };
const body = (extra: Body = {}) => ({ path: "/", referrer: null, layout: "desktop", lang: "fr-FR", ...extra });
const visit = (b: unknown = body(), headers: Record<string, string> = {}) =>
  request(ctx.app).post("/api/visits").set({ "User-Agent": CHROME, ...headers }).send(b as object);
const end = (id: string, durationSec: unknown, headers: Record<string, string> = {}) =>
  request(ctx.app).post(`/api/visits/${id}/end`).set({ "User-Agent": CHROME, "Content-Type": "application/json", ...headers }).send(JSON.stringify({ durationSec }));
const list = async (q = "") => (await request(ctx.app).get(`/api/visits${q}`).set(auth)).body;
const items = async (q = "") => (await list(q)).items as Array<Record<string, any>>;
const summary = () => request(ctx.app).get("/api/visits/summary");
const patchSettings = (b: unknown) => request(ctx.app).patch("/api/settings").set(auth).send(b as object);
const rowCount = () => (ctx.db.prepare("SELECT COUNT(*) AS n FROM visits").get() as { n: number }).n;
const tableNames = () => (ctx.db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all() as Array<{ name: string }>).map((t) => t.name);
const dumpDb = () => JSON.stringify(tableNames().map((t) => ctx.db.prepare(`SELECT * FROM "${t}"`).all()));

describe("POST /api/visits — enregistrement", () => {
  it("201 { visitId } UUID v4 ; visite complète côté admin (forme exacte)", async () => {
    await setup();
    const r = await visit(body({ path: "#/projets", referrer: "https://www.Google.com/search?q=ressane", lang: "fr-FR" }));
    expect(r.status, r.text).toBe(201);
    expect(Object.keys(r.body)).toEqual(["visitId"]);
    expect(r.body.visitId).toMatch(UUID_V4);
    const [v] = await items();
    expect(Object.keys(v).sort()).toEqual(VISIT_KEYS);
    expect(v).toMatchObject({ id: r.body.visitId, day: parisDay(), path: "#/projets", referrerHost: "google.com", layout: "desktop", browser: "chrome", lang: "fr", durationSec: null });
    expect(v.visitor).toMatch(/^[0-9a-f]{8}$/);
    expect(v.createdAt).toMatch(ISO_RE);
    expect(new Date(v.createdAt).getUTCSeconds(), "createdAt arrondi à la minute (R-01)").toBe(0);
    expect(new Date(v.createdAt).getUTCMilliseconds()).toBe(0);
  });

  it("v1.13 : IP réelle (X-Forwarded-For) stockée et exposée à l'admin, jamais le user-agent ; aucun cookie posé", async () => {
    await setup({ env: { TRUST_PROXY: "loopback" } });
    const r = await visit(body(), { "User-Agent": `${CHROME} Espion/4.2`, "X-Forwarded-For": "203.0.113.77" });
    expect(r.status).toBe(201);
    expect(r.headers["set-cookie"]).toBeUndefined();
    for (const t of tableNames().filter((n) => /visit|journey|replay|session/.test(n))) {
      const cols = (ctx.db.prepare(`PRAGMA table_info("${t}")`).all() as Array<{ name: string }>).map((c) => c.name.toLowerCase());
      for (const c of cols) expect(c, `${t}.${c}`).not.toMatch(/agent|^ua$|^ua_|_ua$|forwarded/);
    }
    const dump = dumpDb();
    for (const s of ["Espion/4.2", "Macintosh", "Chrome/130"]) expect(dump, s).not.toContain(s);
    const [v] = await items();
    expect(v!.ip).toBe("203.0.113.77");
    expect(v!.location).toBeNull(); // pas de base GeoIP en test
    expect(v!.label).toBeNull();
  });

  it("v1.13 : PATCH /api/visits/:id renomme (admin), vide efface, 80 car. max, 404 inconnue, 401 sans session", async () => {
    await setup();
    await visit();
    const [v] = await items();
    const url = `/api/visits/${v!.id}`;
    expect((await request(ctx.app).patch(url).send({ label: "Recruteur" })).status).toBe(401);
    const ok = await request(ctx.app).patch(url).set(auth).send({ label: "  Recruteur  " });
    expect(ok.status).toBe(200);
    expect(ok.body.label).toBe("Recruteur");
    expect((await items())[0]!.label).toBe("Recruteur");
    expect((await request(ctx.app).patch(url).set(auth).send({ label: "x".repeat(81) })).status).toBe(400);
    expect((await request(ctx.app).patch(url).set(auth).send({ label: "" })).body.label).toBeNull();
    expect((await request(ctx.app).patch("/api/visits/00000000-0000-4000-8000-000000000000").set(auth).send({ label: "a" })).status).toBe(404);
  });

  it("visitor stable dans la journée (même IP + UA), distinct pour un autre UA ; différent le lendemain (rotation du sel)", async () => {
    await setup();
    await visit();
    advance(3 * 3600_000);
    await visit();
    await visit(body(), { "User-Agent": UA.firefox });
    const day1 = await items();
    expect(day1).toHaveLength(3);
    const chrome = day1.filter((v) => v.browser === "chrome").map((v) => v.visitor);
    expect(new Set(chrome).size).toBe(1);
    expect(day1.find((v) => v.browser === "firefox")!.visitor).not.toBe(chrome[0]);
    advance(DAY_MS);
    await visit();
    const all = await items();
    const next = all.find((v) => v.day === parisDay())!;
    expect(next.visitor).toMatch(/^[0-9a-f]{8}$/);
    expect(next.visitor, "même visiteur non rapprochable d'un jour à l'autre").not.toBe(chrome[0]);
    // R-01 : à la rotation, visitor mis à null sur les jours passés.
    for (const v of all.filter((x) => x.day !== parisDay())) expect(v.visitor, v.day).toBeNull();
  });

  it("R-06 : au plus 5 visiteurs distincts par jour pour une même IP tronquée (au-delà : rattaché au 5e, visite enregistrée)", async () => {
    await setup();
    for (let i = 0; i < 8; i++) expect((await visit(body(), { "User-Agent": `${CHROME} Variante/${i}` })).status).toBe(201);
    const day = await items();
    expect(day).toHaveLength(8);
    expect(new Set(day.map((v) => v.visitor)).size).toBe(5);
    advance(61_000);
    expect((await summary()).body.today).toBe(5);
  });

  it("sel en mémoire uniquement (R-02) : aucune table ni colonne de sel, aucune valeur hex de 64 caractères en base", async () => {
    await setup();
    await visit();
    advance(DAY_MS);
    await visit();
    for (const t of tableNames()) {
      expect(t).not.toMatch(/salt/i);
      const cols = (ctx.db.prepare(`PRAGMA table_info("${t}")`).all() as Array<{ name: string }>).map((c) => c.name);
      for (const c of cols) expect(`${t}.${c}`).not.toMatch(/salt|secret|hmac/i);
    }
    expect(dumpDb()).not.toMatch(/[0-9a-f]{64}/);
  });

  it("R-01 : agrégat visit_daily (day, visitors) des jours passés", async () => {
    await setup();
    const d0 = parisDay();
    await visit();
    await visit(body(), { "User-Agent": UA.firefox });
    advance(DAY_MS);
    await visit();
    const rows = ctx.db.prepare("SELECT * FROM visit_daily").all() as Array<{ day: string; visitors: number }>;
    expect(rows).toContainEqual(expect.objectContaining({ day: d0, visitors: 2 }));
  });

  it("référent réduit au domaine (minuscules, sans www.) ; même domaine que CORS_ORIGIN, invalide ou absent → null", async () => {
    await setup();
    const cases: Array<[string | null, string | null]> = [
      ["https://WWW.LinkedIn.com/in/x?trk=1#frag", "linkedin.com"],
      ["https://news.ycombinator.com/item?id=1", "news.ycombinator.com"],
      ["http://www.example.org", "example.org"],
      ["https://ressane.fr/#/projets", null],
      ["https://www.ressane.fr/", null],
      ["http://localhost:5173/", null],
      ["pas une url", null],
      ["javascript:alert(1)", null],
      ["", null],
      [null, null],
    ];
    for (const [referrer] of cases) expect((await visit(body({ referrer }))).status, String(referrer)).toBe(201);
    const got = (await items("?limit=200")).reverse().map((v) => v.referrerHost);
    expect(got).toEqual(cases.map((c) => c[1]));
  });

  it("famille de navigateur déduite du UA ; layout et lang (sous-étiquette principale) stockés", async () => {
    await setup();
    for (const [name, ua] of Object.entries(UA)) expect((await visit(body({ layout: "iphone", lang: "EN-us" }), { "User-Agent": ua })).status, name).toBe(201);
    const got = (await items("?limit=200")).reverse();
    expect(got.map((v) => v.browser)).toEqual(Object.keys(UA));
    for (const v of got) expect(v).toMatchObject({ layout: "iphone", lang: "en" });
    await visit(body({ lang: null, layout: "ipad" }));
    expect((await items())[0]).toMatchObject({ lang: null, layout: "ipad" });
  });

  it.each([
    ["path vide", body({ path: "" }), "path"],
    ["path > 200", body({ path: `#/blog/${"a".repeat(200)}` }), "path"],
    ["path hors liste blanche (R-04)", body({ path: "#/inconnue" }), "path"],
    ["path avec query", body({ path: "#/projets?q=1" }), "path"],
    ["path formule", body({ path: "=HYPERLINK(1)" }), "path"],
    ["path majuscules", body({ path: "#/Projets" }), "path"],
    ["path 3 segments", body({ path: "#/blog/a/b" }), "path"],
    ["path chemin réel", body({ path: "/admin" }), "path"],
    ["path #/admin exclu de PUBLIC_ROUTES", body({ path: "#/admin" }), "path"],
    ["path #/admin/visites", body({ path: "#/admin/visites" }), "path"],
    ["path absent", { referrer: null, layout: "desktop", lang: null }, "path"],
    ["referrer > 500", body({ referrer: `https://a.test/${"x".repeat(500)}` }), "referrer"],
    ["layout inconnu", body({ layout: "tv" }), "layout"],
    ["layout absent", { path: "/", referrer: null, lang: null }, "layout"],
    ["lang > 35", body({ lang: "f".repeat(36) }), "lang"],
    ["lang non chaîne", body({ lang: 3 as never }), "lang"],
  ])("%s → 400 (%s)", async (_l, b, p) => {
    await setup();
    const r = await visit(b);
    expectApiError(r, 400, "VALIDATION_ERROR");
    expect(detailPaths(r)).toContain(p);
    expect(rowCount()).toBe(0);
  });
});

describe("PUBLIC_ROUTES v1.12 : page, livre, corbeille, memo-vocal", () => {
  it.each(["#/page/a-propos", "#/livre", "#/livre/mon-album", "#/corbeille", "#/memo-vocal"])("%s → 201", async (path) => {
    await setup();
    const r = await visit(body({ path }));
    expect(r.status, JSON.stringify(r.body)).toBe(201);
  });
});

describe("POST /api/visits/reset-total (v1.12) — Admin", () => {
  it("confirm exact « RESET » requis ; total remis à 0 et since = maintenant ; visites et stats conservées", async () => {
    await setup();
    await visit();
    await visit(body(), { "User-Agent": UA.firefox });
    advance(DAY_MS);
    await visit();
    const before = await items("?limit=100");
    expect(before.length).toBe(3);
    expect((await request(ctx.app).post("/api/visits/reset-total").send({ confirm: "RESET" })).status).toBe(401);
    for (const bad of [{}, { confirm: "reset" }, { confirm: "RESET " }, { confirm: true }]) {
      const r = await request(ctx.app).post("/api/visits/reset-total").set(auth).send(bad);
      expectApiError(r, 400, "VALIDATION_ERROR");
    }
    const r = await request(ctx.app).post("/api/visits/reset-total").set(auth).send({ confirm: "RESET" });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.total).toBe(0);
    expect(r.body.since).toMatch(/^\d{4}-\d{2}-\d{2}/);
    expect(await items("?limit=100"), "visites conservées").toHaveLength(3);
    advance(61_000);
    const s = await summary();
    expect(s.body.total).toBe(0);
    expect(s.body.since.slice(0, 10)).toBe(parisDay());
  });
});

describe("PUBLIC_ROUTES v1.11 : nouvelles apps acceptées", () => {
  it.each(["#/plans", "#/terre", "#/terre/x", "#/bras-et-main", "#/assistant", "#/notes"])("%s → 201", async (path) => {
    await setup();
    const r = await visit(body({ path }));
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    expect(rowCount()).toBe(1);
  });

  it("#/inconnu → 400 path", async () => {
    await setup();
    const r = await visit(body({ path: "#/inconnu" }));
    expectApiError(r, 400, "VALIDATION_ERROR");
    expect(detailPaths(r)).toContain("path");
  });
});

describe("exclusions → 204 sans aucune ligne", () => {
  it.each(ROBOTS.map((ua) => [ua || "(UA vide)", ua]))("robot %s", async (_l, ua) => {
    await setup();
    const r = await visit(body(), { "User-Agent": ua });
    expect(r.status).toBe(204);
    expect(r.text).toBe("");
    expect(rowCount()).toBe(0);
  });

  it("jeton admin valide → 204 sans ligne ; Sec-GPC: 1 et DNT: 1 NE sont PAS pris en compte (décision utilisateur, §6 undecies)", async () => {
    await setup();
    expect((await visit(body(), auth)).status).toBe(204);
    expect(rowCount()).toBe(0);
    expect((await visit(body(), { "Sec-GPC": "1" })).status).toBe(201);
    expect((await visit(body(), { DNT: "1" })).status).toBe(201);
    expect(rowCount()).toBe(2);
  });

  it("analytics.enabled = false → 204 sans ligne, summary 404 ; réactivé → compté", async () => {
    await setup();
    expect((await patchSettings({ analytics: { enabled: false } })).status).toBe(200);
    expect((await visit()).status).toBe(204);
    expect(rowCount()).toBe(0);
    expectApiError(await summary(), 404, "NOT_FOUND");
    expect((await patchSettings({ analytics: { enabled: true } })).status).toBe(200);
    expect((await visit()).status).toBe(201);
  });
});

describe("POST /api/visits/:visitId/end", () => {
  it("204 ; durée stockée ; seule la plus grande valeur gardée ; bornée à 14 400", async () => {
    await setup();
    const id = (await visit()).body.visitId;
    for (const [d, expected] of [[30, 30], [10, 30], [120, 120], [86400, 14400], [500, 14400]] as const) {
      const r = await end(id, d);
      expect(r.status, `${d}`).toBe(204);
      expect((await items())[0].durationSec, `après ${d}`).toBe(expected);
    }
  });

  it("R-19 : /end depuis un autre UA (autre empreinte) → 204 sans effet", async () => {
    await setup();
    const id = (await visit()).body.visitId;
    expect((await end(id, 99, { "User-Agent": UA.firefox })).status).toBe(204);
    expect((await items())[0].durationSec).toBeNull();
    expect((await end(id, 20)).status).toBe(204);
    expect((await items())[0].durationSec).toBe(20);
  });

  it("corps envoyé par sendBeacon (Blob application/json, sans Origin applicatif) accepté", async () => {
    await setup();
    const id = (await visit()).body.visitId;
    const r = await request(ctx.app).post(`/api/visits/${id}/end`).set({ "User-Agent": CHROME, "Content-Type": "application/json" }).send('{"durationSec":42}');
    expect(r.status).toBe(204);
    expect((await items())[0].durationSec).toBe(42);
  });

  it("visite inconnue (UUID valide) ou de plus de 24 h → 204 sans effet (pas d'énumération)", async () => {
    await setup();
    expect((await end("3f2a1b4c-5d6e-4f70-8a9b-0c1d2e3f4a5b", 10)).status).toBe(204);
    const id = (await visit()).body.visitId;
    advance(DAY_MS + 60_000);
    expect((await end(id, 50)).status).toBe(204);
    expect((await items("?limit=200")).find((v) => v.id === id)!.durationSec).toBeNull();
  });

  it.each([
    ["négatif", -1],
    ["> 86400", 86401],
    ["décimal", 1.5],
    ["chaîne", "10"],
    ["absent", undefined],
  ])("durationSec %s → 400", async (_l, d) => {
    await setup();
    const id = (await visit()).body.visitId;
    const r = await end(id, d);
    expectApiError(r, 400, "VALIDATION_ERROR");
  });

  it("visitId non UUID → 400 ou 204 (jamais 500, jamais d'écho)", async () => {
    await setup();
    const r = await end("pas-un-uuid", 10);
    expect([400, 204]).toContain(r.status);
  });
});

describe("GET /api/visits/summary — public", () => {
  it("total = somme des visiteurs uniques de chaque jour ; today = uniques du jour ; since ; cache public 60 s", async () => {
    await setup();
    const since = parisDay();
    await visit();
    await visit();
    await visit(body(), { "User-Agent": UA.firefox });
    let r = await summary();
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ total: 2, today: 2, since });
    expect(r.headers["cache-control"]).toMatch(/public/);
    expect(r.headers["cache-control"]).toMatch(/max-age=60\b/);
    advance(DAY_MS);
    await visit();
    advance(61_000);
    r = await summary();
    expect(r.body).toEqual({ total: 3, today: 1, since });
  });

  it("cache serveur 60 s : une nouvelle visite n'apparaît qu'après expiration", async () => {
    await setup();
    await visit();
    expect((await summary()).body.today).toBe(1);
    await visit(body(), { "User-Agent": UA.firefox });
    advance(30_000);
    expect((await summary()).body.today, "encore en cache").toBe(1);
    advance(31_000);
    expect((await summary()).body.today).toBe(2);
  });

  it("visit_totals non purgé : supprimer les visites (sans totals) ne change pas total", async () => {
    await setup();
    await visit();
    await visit(body(), { "User-Agent": UA.firefox });
    expect((await request(ctx.app).delete("/api/visits?all=true").set(auth)).body).toEqual({ deleted: 2 });
    advance(61_000);
    expect((await summary()).body.total).toBe(2);
  });
});

describe("GET /api/visits — admin", () => {
  it("401 anonyme ; pagination (défaut 50, max 200) ; tri createdAt DESC ; filtres", async () => {
    await setup();
    expectApiError(await request(ctx.app).get("/api/visits"), 401, "UNAUTHORIZED");
    expectApiError(await request(ctx.app).get("/api/visits/stats"), 401, "UNAUTHORIZED");
    expectApiError(await request(ctx.app).get("/api/visits.csv"), 401, "UNAUTHORIZED");
    expectApiError(await request(ctx.app).delete("/api/visits?all=true"), 401, "UNAUTHORIZED");
    for (let i = 0; i < 55; i++) {
      await visit(body({ path: i % 2 ? "#/projets" : "/", layout: i % 3 ? "desktop" : "iphone", referrer: i % 5 ? null : "https://github.com/x" }), { "User-Agent": i % 4 ? CHROME : UA.firefox });
      advance(1000);
    }
    const p1 = await list();
    expect(p1).toMatchObject({ total: 55, page: 1, limit: 50 });
    expect(p1.items).toHaveLength(50);
    const dates = p1.items.map((v: any) => v.createdAt);
    expect([...dates].sort().reverse()).toEqual(dates);
    expect((await list("?page=2")).items).toHaveLength(5);
    expectApiError(await request(ctx.app).get("/api/visits?limit=201").set(auth), 400, "VALIDATION_ERROR");
    expect((await items("?path=%23%2Fprojets&limit=200")).every((v) => v.path === "#/projets")).toBe(true);
    expect((await list("?path=%23%2Fprojets")).total).toBe(27);
    expect((await list("?layout=iphone")).total).toBe(19);
    expect((await list("?browser=firefox")).total).toBe(14);
    expect((await list("?referrer=github.com")).total).toBe(11);
    expect((await list("?referrer=direct")).total).toBe(44);
    expect((await list(`?from=${parisDay()}&to=${parisDay()}`)).total).toBe(55);
    expect((await list(`?from=${parisDay(new Date(clock.getTime() + DAY_MS))}`)).total).toBe(0);
    for (const q of ["?layout=tv", "?browser=netscape", "?from=2026-13-01", "?to=hier"]) expectApiError(await request(ctx.app).get(`/api/visits${q}`).set(auth), 400, "VALIDATION_ERROR");
  });
});

describe("GET /api/visits/stats — admin", () => {
  it("granularité jour : périodes vides incluses (0), totaux, top, répartitions", async () => {
    await setup();
    const d0 = parisDay();
    await visit(body({ path: "/", referrer: "https://github.com/a" }));
    const id = (await visit(body({ path: "#/projets" }))).body.visitId;
    await end(id, 100);
    await visit(body({ path: "#/projets", layout: "iphone" }), { "User-Agent": UA.safari });
    advance(2 * DAY_MS);
    const d2 = parisDay();
    const v = (await visit(body({ path: "#/cv" }), { "User-Agent": UA.firefox })).body.visitId;
    await end(v, 50, { "User-Agent": UA.firefox }); // R-19 : même empreinte que la création
    const r = await request(ctx.app).get(`/api/visits/stats?from=${d0}&to=${d2}`).set(auth);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const s = r.body;
    expect(s).toMatchObject({ from: d0, to: d2, granularity: "day" });
    expect(s.series.map((p: any) => p.period)).toEqual([d0, parisDay(new Date(clock.getTime() - DAY_MS)), d2]);
    expect(s.series[0]).toEqual({ period: d0, visitors: 2, visits: 3, avgDurationSec: 100 });
    expect(s.series[1]).toEqual({ period: s.series[1].period, visitors: 0, visits: 0, avgDurationSec: null });
    expect(s.series[2]).toMatchObject({ visitors: 1, visits: 1, avgDurationSec: 50 });
    expect(s.totals).toEqual({ visits: 4, visitors: 3, avgDurationSec: 75 });
    expect(s.topPages[0]).toEqual({ path: "#/projets", visits: 2 });
    expect(s.topPages).toHaveLength(3);
    expect(s.topReferrers).toEqual(expect.arrayContaining([{ host: null, visits: 3 }, { host: "github.com", visits: 1 }]));
    expect(s.layouts).toEqual({ desktop: 3, ipad: 0, iphone: 1 });
    expect(s.browsers).toEqual({ chrome: 2, safari: 1, firefox: 1, edge: 0, opera: 0, samsung: 0, other: 0 });
    const f = (await request(ctx.app).get(`/api/visits/stats?from=${d0}&to=${d2}&layout=desktop`).set(auth)).body;
    expect(f.series[0].visitors, "avec filtre : visitors null hors jour courant (R-01)").toBeNull();
    expect(f.series[0].visits).toBe(2);
    expect(f.series[2].visitors).toBe(1);
  });

  it("défaut : 30 derniers jours (30 ou 31 périodes, se terminant aujourd'hui) ; top limité à 10", async () => {
    await setup();
    for (let i = 0; i < 12; i++) await visit(body({ path: `#/blog/article-${i}`, referrer: `https://site${i}.test/` }));
    const s = (await request(ctx.app).get("/api/visits/stats").set(auth)).body;
    expect(s.granularity).toBe("day");
    expect(s.to).toBe(parisDay());
    expect([30, 31]).toContain(s.series.length);
    expect(s.series.at(-1).period).toBe(parisDay());
    expect(s.topPages).toHaveLength(10);
    expect(s.topReferrers).toHaveLength(10);
  });

  it("granularité semaine ISO : period = lundi YYYY-MM-DD, semaines vides incluses", async () => {
    await setup();
    await visit();
    const from = parisDay();
    advance(14 * DAY_MS);
    await visit();
    const to = parisDay();
    const s = (await request(ctx.app).get(`/api/visits/stats?from=${from}&to=${to}&granularity=week`).set(auth)).body;
    expect(s.granularity).toBe("week");
    for (const p of s.series) expect(new Date(`${p.period}T12:00:00Z`).getUTCDay(), `${p.period} doit être un lundi`).toBe(1);
    expect(s.series).toHaveLength(3);
    expect(s.series.map((p: any) => p.visits)).toEqual([1, 0, 1]);
    const periods = s.series.map((p: any) => Date.parse(`${p.period}T00:00:00Z`));
    for (let i = 1; i < periods.length; i++) expect(periods[i] - periods[i - 1]).toBe(7 * DAY_MS);
    expectApiError(await request(ctx.app).get("/api/visits/stats?granularity=month").set(auth), 400, "VALIDATION_ERROR");
  });
});

describe("GET /api/visits.csv — admin", () => {
  it("BOM, en-tête exact, Content-Disposition, formules neutralisées (référent), filtres", async () => {
    await setup();
    // path est en liste blanche (R-04) : l'injection ne peut venir que du domaine référent.
    await visit(body({ path: "#/projets", referrer: "https://-2+3.evil.test/" }));
    await visit(body({ path: "#/cv", referrer: "https://=cmd.evil.test/" }));
    await visit(body({ path: "#/blog/normal", referrer: "https://+x.evil.test/" }));
    await visit(body({ path: "/" }), { "User-Agent": UA.firefox });
    const r = await request(ctx.app).get("/api/visits.csv").set(auth).buffer(true).parse((res, cb) => {
      const chunks: Buffer[] = [];
      res.on("data", (c: Buffer) => chunks.push(c));
      res.on("end", () => cb(null, Buffer.concat(chunks)));
    });
    expect(r.status).toBe(200);
    expect(r.headers["content-type"]).toMatch(/^text\/csv; charset=utf-8/i);
    expect(r.headers["content-disposition"]).toBe('attachment; filename="visites.csv"');
    const buf = r.body as Buffer;
    expect([...buf.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    const text = buf.subarray(3).toString("utf8");
    const lines = text.split(/\r?\n/).filter(Boolean);
    expect(lines[0]).toBe("id,day,createdAt,visitor,path,referrerHost,layout,browser,lang,durationSec,label,ip,city,region,country,latitude,longitude");
    expect(lines).toHaveLength(5);
    const hosts = (await items()).map((v) => v.referrerHost).filter(Boolean) as string[];
    for (const h of hosts.filter((x) => /^[=+\-@]/.test(x))) {
      expect(text, h).toContain(`'${h}`);
      expect(text).not.toMatch(new RegExp(`(^|,|")${h.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "m"));
    }
    const ff = await request(ctx.app).get("/api/visits.csv?browser=firefox").set(auth);
    expect(ff.text.split(/\r?\n/).filter(Boolean)).toHaveLength(2);
  });
});

describe("DELETE /api/visits — admin", () => {
  it("sans paramètre → 400 ; from/to ; all=true ; all=true&totals=true remet visit_totals (since = aujourd'hui)", async () => {
    await setup();
    expectApiError(await request(ctx.app).delete("/api/visits").set(auth), 400, "VALIDATION_ERROR");
    const d0 = parisDay();
    await visit();
    await visit(body(), { "User-Agent": UA.firefox });
    advance(DAY_MS);
    const d1 = parisDay();
    await visit();
    let r = await request(ctx.app).delete(`/api/visits?from=${d0}&to=${d0}`).set(auth);
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ deleted: 2 });
    expect((await items()).map((v) => v.day)).toEqual([d1]);
    r = await request(ctx.app).delete(`/api/visits?from=${d1}`).set(auth);
    expect(r.body).toEqual({ deleted: 1 });
    await visit(body(), { "User-Agent": UA.safari });
    r = await request(ctx.app).delete("/api/visits?all=true&totals=true").set(auth);
    expect(r.body).toEqual({ deleted: 1 });
    advance(61_000);
    expect((await summary()).body).toEqual({ total: 0, today: 0, since: d1 });
  });
});

describe("conservation : analytics.retentionMonths", () => {
  it("réduire la durée purge immédiatement les visites plus anciennes ; les récentes restent", async () => {
    await setup();
    advance(-70 * DAY_MS);
    await visit(body({ path: "#/blog/ancienne" }));
    advance(70 * DAY_MS);
    await visit(body({ path: "#/blog/recente" }));
    expect(rowCount()).toBe(2);
    expect((await patchSettings({ analytics: { retentionMonths: 1 } })).status).toBe(200);
    expect((await items()).map((v) => v.path)).toEqual(["#/blog/recente"]);
  });

  it("au démarrage : visites au-delà de 13 mois supprimées", async () => {
    await setup();
    advance(-14 * 31 * DAY_MS);
    await visit(body({ path: "#/blog/tres-ancienne" }));
    advance(14 * 31 * DAY_MS);
    await visit(body({ path: "#/blog/recente" }));
    // Redémarrage simulé : nouvelle app sur la même base.
    const { createApp } = await import("../../server/src/app.js");
    createApp({ config: ctx.config, db: ctx.db, now: () => clock } as never);
    expect((ctx.db.prepare("SELECT path FROM visits").all() as Array<{ path: string }>).map((v) => v.path)).toEqual(["#/blog/recente"]);
  });
});

describe("limiteur visit (POST /api/visits et /end, partagé)", () => {
  it("429 au-delà de la limite partagée ; exclu du limiteur global", async () => {
    await setup({ rateLimits: { visit: { windowMs: 60_000, max: 3 }, global: { windowMs: 60_000, max: 2 } } });
    const id = (await visit()).body.visitId;
    expect((await end(id, 1)).status).toBe(204);
    expect((await visit()).status).toBe(201);
    expectApiError(await end(id, 2), 429, "RATE_LIMITED");
    expectApiError(await visit(), 429, "RATE_LIMITED");
  });

  it("limite par défaut : 30 / 10 min / IP", () => {
    expect((loadConfig(baseEnv()).rateLimits as Record<string, unknown>).visit).toEqual({ windowMs: 10 * 60_000, max: 30 });
  });
});

describe("journalisation", () => {
  it("routes /api/visits* et /api/replays/* publiques non journalisées par pino-http", async () => {
    const lines: string[] = [];
    const stream = new Writable({ write(c, _e, cb) { lines.push(String(c)); cb(); } });
    await setup({ logger: pino({ level: "trace" }, stream) });
    lines.length = 0;
    const id = (await visit()).body.visitId;
    await end(id, 5);
    await summary();
    expect(lines.filter((l) => l.includes("/api/visits")), lines.join("\n")).toEqual([]);
    await request(ctx.app).get("/api/settings");
    expect(lines.some((l) => l.includes("/api/settings")), "les autres routes restent journalisées").toBe(true);
  });
});

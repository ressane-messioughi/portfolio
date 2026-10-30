import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterEach, describe, expect, it } from "vitest";
import { loadConfig } from "../../server/src/config/env.js";
import { baseEnv, detailPaths, expectApiError } from "./helpers.js";
import { CHROME, type Ctx, DAY_MS, MIN_MS, newVisit, postEvents, restart, session, setupV110 } from "./v110.js";

/** Q36 (parcours) — API v1.10 §6 duodecies : POST /api/visits/:visitId/events, historique Terminal relié, purge. */

let ctx: Ctx;
afterEach(() => ctx?.cleanup());
const iso = () => ctx.clock.now.toISOString();
const page = (path = "#/projets", at = iso()) => ({ type: "page", at, path });
const app = (appId = "terminal", action = "open", at = iso()) => ({ type: "app", at, appId, action });
const safari = (url: string, extra: Record<string, unknown> = {}) => ({ type: "safari", at: iso(), url, host: new URL(url).hostname, title: "Exemple", embeddable: true, reason: "ok", ...extra });
const events = async (id: string) => (await session(ctx, id)).body.events as Array<Record<string, any>>;

describe("POST /api/visits/:visitId/events", () => {
  it("204 ; événements page/app/safari restitués dans le détail de session (chronologique)", async () => {
    ctx = await setupV110();
    const id = await newVisit(ctx);
    ctx.advance(5_000);
    const t1 = iso();
    ctx.advance(5_000);
    const t2 = iso();
    const r = await postEvents(ctx, id, [app("terminal", "open", t2), page("#/projets", t1), safari("https://exemple.org/a")]);
    expect(r.status, r.text).toBe(204);
    expect(r.text).toBe("");
    const ev = await events(id);
    expect(ev.map((e) => e.type)).toEqual(["page", "app", "safari"]);
    expect(ev[0]).toEqual({ type: "page", at: t1, path: "#/projets" });
    expect(ev[1]).toEqual({ type: "app", at: t2, appId: "terminal", action: "open" });
    expect(ev[2]).toMatchObject({ type: "safari", url: "https://exemple.org/a", host: "exemple.org", title: "Exemple", embeddable: true, reason: "ok" });
  });

  it("Safari : query et fragment retirés (pas de recherches ni de jetons), host en minuscules", async () => {
    ctx = await setupV110();
    const id = await newVisit(ctx);
    await postEvents(ctx, id, [safari("https://www.bing.com/search?q=mot+de+passe&token=abc#res", { host: "WWW.Bing.COM" }), safari("https://Exemple.ORG/chemin/page?utm=x")]);
    const ev = await events(id);
    expect(ev[0]).toMatchObject({ url: "https://www.bing.com/search", host: "www.bing.com" });
    expect(ev[1].url).toBe("https://exemple.org/chemin/page");
    expect(JSON.stringify(ev)).not.toMatch(/mot\+de\+passe|token=abc|utm=/);
  });

  it("Safari renormalisé (R-20) : host recalculé depuis url (valeur client ignorée), identifiants retirés, punycode, title tronqué à 120 ; http: ignoré", async () => {
    ctx = await setupV110();
    const id = await newVisit(ctx);
    await postEvents(ctx, id, [
      safari("https://user:pass@exemple.org/a", { host: "evil.test", title: "t".repeat(300) }),
      safari("https://café.example/menu", { host: "café.example" }),
      { type: "safari", at: iso(), url: "http://exemple.org/clair", host: "exemple.org", title: null, embeddable: false, reason: "not-https" },
    ]);
    const ev = (await events(id)).filter((e) => e.type === "safari");
    expect(ev, "l'événement http: est ignoré").toHaveLength(2);
    expect(ev[0]).toMatchObject({ url: "https://exemple.org/a", host: "exemple.org" });
    expect(ev[0].title).toHaveLength(120);
    expect(JSON.stringify(ev)).not.toMatch(/user|pass@|evil\.test/);
    expect(ev[1]).toMatchObject({ url: "https://xn--caf-dma.example/menu", host: "xn--caf-dma.example" });
  });

  it("R-19 : écriture depuis une autre empreinte (autre UA) → 204 sans effet", async () => {
    ctx = await setupV110();
    const id = await newVisit(ctx);
    expect((await postEvents(ctx, id, [page("#/cv")], { "User-Agent": `${CHROME} Intrus` })).status).toBe(204);
    expect(await events(id)).toEqual([]);
    const h = await request(ctx.app).post("/api/terminal/history").set("User-Agent", `${CHROME} Intrus`).send({ input: "rm", resolved: null, sessionId: id });
    expect(h.status).toBe(204);
    expect((await session(ctx, id)).body.session.counts.commands).toBe(0);
  });

  it("`at` borné à [visit.createdAt, maintenant]", async () => {
    ctx = await setupV110();
    const id = await newVisit(ctx);
    ctx.advance(2 * MIN_MS);
    await postEvents(ctx, id, [page("/", "2000-01-01T00:00:00.000Z"), page("#/cv", "2100-01-01T00:00:00.000Z")]);
    const s = (await session(ctx, id)).body;
    const [a, b] = s.events.map((e: any) => Date.parse(e.at));
    expect(a).toBeGreaterThanOrEqual(Date.parse(s.session.createdAt));
    expect(a).toBeLessThanOrEqual(ctx.clock.now.getTime());
    expect(b).toBeLessThanOrEqual(ctx.clock.now.getTime());
    expect(b).toBeGreaterThan(Date.now() - 2 * DAY_MS);
  });

  it.each([
    ["events vide", []],
    ["events > 50", Array.from({ length: 51 }, () => ({ type: "page", at: new Date().toISOString(), path: "/" }))],
    ["type command refusé (lecture seule)", [{ type: "command", at: new Date().toISOString(), input: "ls", resolved: "ls" }]],
    ["type inconnu", [{ type: "click", at: new Date().toISOString() }]],
    ["page path hors liste blanche", [{ type: "page", at: new Date().toISOString(), path: "#/inconnue" }]],
    ["page path #/admin (exclu de PUBLIC_ROUTES)", [{ type: "page", at: new Date().toISOString(), path: "#/admin" }]],
    ["page path avec query", [{ type: "page", at: new Date().toISOString(), path: "#/projets?x=1" }]],
    ["app appId invalide", [{ type: "app", at: new Date().toISOString(), appId: "Terminal!", action: "open" }]],
    ["app action inconnue", [{ type: "app", at: new Date().toISOString(), appId: "terminal", action: "minimize" }]],
    ["safari reason inconnue", [{ type: "safari", at: new Date().toISOString(), url: "https://exemple.org/", host: "exemple.org", title: null, embeddable: true, reason: "maybe" }]],
    ["safari embeddable non booléen", [{ type: "safari", at: new Date().toISOString(), url: "https://exemple.org/", host: "exemple.org", title: null, embeddable: "oui", reason: "ok" }]],
    ["at invalide", [{ type: "page", at: "hier", path: "/" }]],
    ["events absent", undefined],
  ])("%s → 400", async (_l, evs) => {
    ctx = await setupV110();
    const id = await newVisit(ctx);
    const r = await postEvents(ctx, id, evs);
    expectApiError(r, 400, "VALIDATION_ERROR");
    expect(detailPaths(r).some((p) => p.startsWith("events")), detailPaths(r).join(",")).toBe(true);
    expect(await events(id)).toEqual([]);
  });

  it("corps > 64 Ko → 413", async () => {
    ctx = await setupV110();
    const id = await newVisit(ctx);
    const evs = Array.from({ length: 50 }, () => safari(`https://exemple.org/${"a".repeat(1300)}`, { title: "t".repeat(200) }));
    expect(JSON.stringify({ events: evs }).length).toBeGreaterThan(64 * 1024);
    const r = await postEvents(ctx, id, evs);
    expectApiError(r, 413, "PAYLOAD_TOO_LARGE");
  });

  it("visite inconnue, de plus de 24 h → 204 sans effet ; plafond de 500 événements par session", async () => {
    ctx = await setupV110();
    expect((await postEvents(ctx, randomUUID(), [page()])).status).toBe(204);
    const id = await newVisit(ctx);
    for (let i = 0; i < 10; i++) expect((await postEvents(ctx, id, Array.from({ length: 50 }, () => page("/")))).status).toBe(204);
    expect(await events(id)).toHaveLength(500);
    expect((await postEvents(ctx, id, [page("#/cv")])).status).toBe(204);
    expect(await events(id), "plafond atteint : rien de plus").toHaveLength(500);
    const old = await newVisit(ctx, {}, `${CHROME} Autre`);
    ctx.advance(DAY_MS + MIN_MS);
    expect((await postEvents(ctx, old, [page()], { "User-Agent": `${CHROME} Autre` })).status).toBe(204);
    expect(await events(old)).toEqual([]);
  });

  it("exclusions : jeton admin, analytics.enabled=false → 204 sans stockage ; Sec-GPC ignoré (enregistré)", async () => {
    ctx = await setupV110();
    const id = await newVisit(ctx);
    expect((await postEvents(ctx, id, [page("#/cv")], ctx.auth)).status).toBe(204);
    expect(await events(id)).toEqual([]);
    expect((await postEvents(ctx, id, [page("#/cv")], { "Sec-GPC": "1" })).status).toBe(204);
    expect(await events(id)).toHaveLength(1);
    expect((await request(ctx.app).patch("/api/settings").set(ctx.auth).send({ analytics: { enabled: false } })).status).toBe(200);
    expect((await postEvents(ctx, id, [page("#/blog")])).status).toBe(204);
    expect(await events(id)).toHaveLength(1);
  });

  it("limiteur journey : 429 au-delà ; exclu du global ; défaut 60 / 10 min / IP", async () => {
    ctx = await setupV110({ rateLimits: { journey: { windowMs: 60_000, max: 2 }, global: { windowMs: 60_000, max: 1000 } } });
    const id = await newVisit(ctx);
    for (let i = 0; i < 2; i++) expect((await postEvents(ctx, id, [page()])).status).toBe(204);
    expectApiError(await postEvents(ctx, id, [page()]), 429, "RATE_LIMITED");
    expect((loadConfig(baseEnv()).rateLimits as Record<string, unknown>).journey).toEqual({ windowMs: 10 * 60_000, max: 60 });
  });
});

describe("historique Terminal relié à la session (sessionId = visitId)", () => {
  it("commande envoyée avec le visitId → événement `command` fusionné dans le détail ; UUID quelconque accepté mais non relié", async () => {
    ctx = await setupV110();
    const id = await newVisit(ctx);
    ctx.advance(1000);
    await postEvents(ctx, id, [page("#/terminal")]);
    ctx.advance(1000);
    const h = await request(ctx.app).post("/api/terminal/history").set("User-Agent", CHROME).send({ input: "whoami", resolved: "whoami", sessionId: id });
    expect(h.status, h.text).toBe(204);
    const other = await request(ctx.app).post("/api/terminal/history").set("User-Agent", CHROME).send({ input: "ls", resolved: "ls", sessionId: randomUUID() });
    expect(other.status, "ancien sessionId UUID v4 : rétrocompatible").toBe(204);
    const s = (await session(ctx, id)).body;
    expect(s.events.map((e: any) => e.type)).toEqual(["page", "command"]);
    expect(s.events[1]).toMatchObject({ type: "command", input: "whoami", resolved: "whoami" });
    expect(s.session.counts).toEqual({ pages: 1, apps: 0, sites: 0, commands: 1 });
  });
});

describe("purge historyRetentionDays (démarrage)", () => {
  it("événements et commandes au-delà de 90 jours supprimés ; visite conservée (13 mois)", async () => {
    ctx = await setupV110();
    ctx.advance(-100 * DAY_MS);
    const id = await newVisit(ctx);
    await postEvents(ctx, id, [page("#/cv")]);
    await request(ctx.app).post("/api/terminal/history").set("User-Agent", CHROME).send({ input: "help", resolved: "help", sessionId: id });
    ctx.advance(100 * DAY_MS);
    const recent = await newVisit(ctx, {}, `${CHROME} Recent`);
    await postEvents(ctx, recent, [page("#/blog")], { "User-Agent": `${CHROME} Recent` });
    await restart(ctx);
    const s = await session(ctx, id);
    expect(s.status).toBe(200);
    expect(s.body.events).toEqual([]);
    expect(await events(recent)).toHaveLength(1);
  });

  it("historyRetentionDays réduit à 7 : purge au démarrage suivant", async () => {
    ctx = await setupV110();
    ctx.advance(-10 * DAY_MS);
    const id = await newVisit(ctx);
    await postEvents(ctx, id, [page("#/cv")]);
    ctx.advance(10 * DAY_MS);
    expect((await request(ctx.app).patch("/api/settings").set(ctx.auth).send({ analytics: { historyRetentionDays: 7 } })).status).toBe(200);
    await restart(ctx);
    expect(await events(id)).toEqual([]);
  });
});

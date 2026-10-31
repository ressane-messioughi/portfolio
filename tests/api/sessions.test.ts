import request from "supertest";
import { afterEach, describe, expect, it } from "vitest";
import { expectApiError } from "./helpers.js";
import { CHROME, type Ctx, FIREFOX, gz, newVisit, postChunk, postEvents, replay, rr, session, setupV110 } from "./v110.js";

/** Q37 (sessions) — API v1.10 §6 duodecies : GET /api/sessions, détail fusionné, export (droit d'accès), suppression (effacement). */

const SUMMARY_KEYS = ["browser", "counts", "createdAt", "day", "durationSec", "id", "ip", "label", "lang", "layout", "location", "path", "referrerHost", "replay", "visitor"];
let ctx: Ctx;
afterEach(() => ctx?.cleanup());
const iso = () => ctx.clock.now.toISOString();
const list = (q = "") => request(ctx.app).get(`/api/sessions${q}`).set(ctx.auth);
const history = (id: string, input: string, ua = CHROME) =>
  request(ctx.app).post("/api/terminal/history").set("User-Agent", ua).send({ input, resolved: input, sessionId: id });

/** Une session complète : 2 pages, 1 app, 1 site, 2 commandes, 2 chunks de replay. */
async function fullSession(ua = CHROME, extra: Record<string, unknown> = {}) {
  const id = await newVisit(ctx, extra, ua);
  const h = { "User-Agent": ua };
  ctx.advance(1000);
  await postEvents(ctx, id, [{ type: "page", at: iso(), path: "#/projets" }], h);
  ctx.advance(1000);
  await history(id, "whoami", ua);
  ctx.advance(1000);
  await postEvents(ctx, id, [
    { type: "app", at: iso(), appId: "safari", action: "open" },
    { type: "safari", at: iso(), url: "https://exemple.org/a", host: "exemple.org", title: "Exemple", embeddable: true, reason: "ok" },
  ], h);
  ctx.advance(1000);
  await history(id, "ls", ua);
  ctx.advance(1000);
  await postEvents(ctx, id, [{ type: "page", at: iso(), path: "#/cv" }], h);
  await postChunk(ctx, id, 0, gz(rr(3, 1000)), h);
  await postChunk(ctx, id, 1, gz(rr(2, 9000)), h);
  return id;
}

describe("GET /api/sessions — liste", () => {
  it("401 anonyme ; forme SessionSummary ; compteurs ; replay ; tri createdAt DESC", async () => {
    ctx = await setupV110();
    for (const path of ["/api/sessions", "/api/sessions/x", "/api/sessions/x/export"]) expectApiError(await request(ctx.app).get(path), 401, "UNAUTHORIZED");
    expectApiError(await request(ctx.app).delete("/api/sessions/x"), 401, "UNAUTHORIZED");
    const a = await fullSession();
    ctx.advance(60_000);
    const b = await newVisit(ctx, { layout: "iphone" }, FIREFOX);
    const r = await list();
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ total: 2, page: 1, limit: 50, totalPages: 1 });
    expect(r.body.items.map((s: any) => s.id)).toEqual([b, a]);
    for (const s of r.body.items) expect(Object.keys(s).sort()).toEqual(SUMMARY_KEYS);
    const full = r.body.items[1];
    expect(full.counts).toEqual({ pages: 2, apps: 1, sites: 1, commands: 2 });
    expect(full.replay).toMatchObject({ chunks: 2, sizeBytes: gz(rr(3, 1000)).length + gz(rr(2, 9000)).length });
    expect(full.replay.durationMs).toBeGreaterThanOrEqual(0);
    expect(r.body.items[0]).toMatchObject({ layout: "iphone", browser: "firefox", replay: null, counts: { pages: 0, apps: 0, sites: 0, commands: 0 } });
  });

  it("filtres from/to, layout, hasReplay, q (sous-chaîne du sessionId) ; limit défaut 50, max 100", async () => {
    ctx = await setupV110();
    const d0 = ctx.day();
    const a = await fullSession();
    const b = await newVisit(ctx, { layout: "ipad" }, FIREFOX);
    ctx.advance(24 * 3600_000);
    const c = await newVisit(ctx, {}, `${CHROME} J1`);
    const ids = async (q: string) => ((await list(q)).body.items as Array<{ id: string }>).map((s) => s.id);
    expect(await ids(`?from=${d0}&to=${d0}`)).toEqual([b, a]);
    expect(await ids(`?from=${ctx.day()}`)).toEqual([c]);
    expect(await ids("?layout=ipad")).toEqual([b]);
    expect(await ids("?hasReplay=true")).toEqual([a]);
    expect((await ids("?hasReplay=false")).sort()).toEqual([b, c].sort());
    expect(await ids(`?q=${a.slice(9, 18)}`)).toEqual([a]);
    expect((await list("?limit=100")).status).toBe(200);
    for (const q of ["?limit=101", "?layout=tv", "?hasReplay=oui", "?from=2026-02-30x"]) expectApiError(await list(q), 400, "VALIDATION_ERROR");
  });
});

describe("GET /api/sessions/:sessionId — détail fusionné", () => {
  it("événements chronologiques, commandes fusionnées depuis terminal_history ; 404 si inconnue", async () => {
    ctx = await setupV110();
    const id = await fullSession();
    const r = await session(ctx, id);
    expect(r.status).toBe(200);
    expect(Object.keys(r.body).sort()).toEqual(["events", "session"]);
    expect(r.body.session.id).toBe(id);
    expect(r.body.events.map((e: any) => e.type)).toEqual(["page", "command", "app", "safari", "command", "page"]);
    expect(r.body.events[1]).toMatchObject({ type: "command", input: "whoami", resolved: "whoami" });
    const at = r.body.events.map((e: any) => Date.parse(e.at));
    expect([...at].sort((x, y) => x - y)).toEqual(at);
    expectApiError(await session(ctx, "3f2a1b4c-5d6e-4f70-8a9b-0c1d2e3f4a5b"), 404, "NOT_FOUND");
  });
});

describe("GET /api/sessions/:sessionId/export — droit d'accès", () => {
  it("JSON complet en pièce jointe, sans les événements rrweb", async () => {
    ctx = await setupV110();
    const id = await fullSession();
    const r = await request(ctx.app).get(`/api/sessions/${id}/export`).set(ctx.auth).buffer(true);
    expect(r.status).toBe(200);
    expect(r.headers["content-type"]).toMatch(/application\/json/);
    expect(r.headers["content-disposition"]).toBe(`attachment; filename="session-${id}.json"`);
    const body = JSON.parse(r.text);
    const text = JSON.stringify(body);
    expect(text).toContain(id);
    expect(text).toContain("#/projets");
    expect(text).toContain("whoami");
    expect(text).toContain("exemple.org");
    expect(text, "métadonnées du replay présentes").toMatch(/sizeBytes/);
    expect(text, "aucun événement rrweb (timestamp/data des chunks)").not.toMatch(/"timestamp":\s*1000|"data":\s*\{\s*"i"/);
    expectApiError(await request(ctx.app).get("/api/sessions/3f2a1b4c-5d6e-4f70-8a9b-0c1d2e3f4a5b/export").set(ctx.auth), 404, "NOT_FOUND");
  });
});

describe("DELETE /api/sessions/:sessionId — droit à l'effacement", () => {
  it("supprime visite, événements, commandes liées et replay (compteurs) ; visit_totals inchangé ; 404 ensuite", async () => {
    ctx = await setupV110();
    const id = await fullSession();
    const keep = await fullSession(FIREFOX);
    ctx.advance(61_000);
    const before = (await request(ctx.app).get("/api/visits/summary")).body.total;
    const r = await request(ctx.app).delete(`/api/sessions/${id}`).set(ctx.auth);
    expect(r.status, r.text).toBe(200);
    expect(r.body).toEqual({ deleted: { visits: 1, events: 4, commands: 2, replayChunks: 2 } });
    expectApiError(await session(ctx, id), 404, "NOT_FOUND");
    expect((await replay(ctx, id)).status).toBe(404);
    const hist = (await request(ctx.app).get("/api/terminal/history?limit=100").set(ctx.auth)).body.items as Array<{ sessionId: string }>;
    expect(hist.some((h) => h.sessionId === id)).toBe(false);
    expect(hist.filter((h) => h.sessionId === keep)).toHaveLength(2);
    expect((await session(ctx, keep)).status, "les autres sessions restent").toBe(200);
    ctx.advance(61_000);
    expect((await request(ctx.app).get("/api/visits/summary")).body.total, "agrégat anonyme inchangé").toBe(before);
    const dump = JSON.stringify(
      (ctx.db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all() as Array<{ name: string }>).map((t) => ctx.db.prepare(`SELECT * FROM "${t.name}"`).all()),
    );
    expect(dump, "plus aucune trace de l'id en base").not.toContain(id);
    expectApiError(await request(ctx.app).delete(`/api/sessions/${id}`).set(ctx.auth), 404, "NOT_FOUND");
  });
});

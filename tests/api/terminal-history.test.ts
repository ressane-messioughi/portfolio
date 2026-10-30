import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterEach, describe, expect, it } from "vitest";
import { createApp } from "../../server/src/app.js";
import { ISO_RE, bearer, buildApp, detailPaths, expectApiError, login } from "./helpers.js";

/** API v1.8 §6 octies — historique des commandes Terminal (Q24). */

const BASE = "/api/terminal/history";
const DAY = 24 * 3600_000;
let ctx: ReturnType<typeof buildApp>;
afterEach(() => ctx?.cleanup());

async function setup(opts: Parameters<typeof buildApp>[0] = {}) {
  ctx = buildApp(opts);
  return bearer(await login(ctx.app));
}
const post = (body: unknown, headers: Record<string, string> = {}) => request(ctx.app).post(BASE).set(headers).send(body as object);
const entry = (input: string, extra: Record<string, unknown> = {}) => ({ input, resolved: null, sessionId: SID, ...extra });
const SID = randomUUID();

describe("POST /api/terminal/history — public", () => {
  it("204 sans corps, sans jeton ; l'entrée est visible côté admin (forme exacte)", async () => {
    const auth = await setup();
    const res = await post(entry("projets", { resolved: "projets" }));
    expect(res.status, res.text).toBe(204);
    expect(res.text).toBe("");
    const list = await request(ctx.app).get(BASE).set(auth);
    expect(list.status).toBe(200);
    expect(list.body.items).toHaveLength(1);
    const e = list.body.items[0];
    expect(Object.keys(e).sort()).toEqual(["createdAt", "id", "input", "resolved", "sessionId"]);
    expect(e).toMatchObject({ input: "projets", resolved: "projets", sessionId: SID });
    expect(e.createdAt).toMatch(ISO_RE);
  });

  it("input tronqué à 200 ; 2000 accepté ; 2001 → 400", async () => {
    const auth = await setup();
    expect((await post(entry("x".repeat(2000)))).status).toBe(204);
    const items = (await request(ctx.app).get(BASE).set(auth)).body.items;
    expect(items[0].input).toHaveLength(200);
    expectApiError(await post(entry("x".repeat(2001))), 400, "VALIDATION_ERROR");
  });

  it.each([
    ["input vide", entry(""), "input"],
    ["input absent", { resolved: null, sessionId: SID }, "input"],
    ["resolved > 64", entry("a", { resolved: "r".repeat(65) }), "resolved"],
    ["resolved non chaîne", entry("a", { resolved: 3 }), "resolved"],
    ["sessionId absent", { input: "a", resolved: null }, "sessionId"],
    ["sessionId non UUID", entry("a", { sessionId: "abc" }), "sessionId"],
    ["sessionId UUID v1 (pas v4)", entry("a", { sessionId: "6ba7b810-9dad-11d1-80b4-00c04fd430c8" }), "sessionId"],
  ])("%s → 400 sur %s", async (_l, body, path) => {
    await setup();
    const res = await post(body);
    expectApiError(res, 400, "VALIDATION_ERROR");
    expect(detailPaths(res)).toContain(path);
  });

  it("aucune IP ni user-agent en base : ni colonne, ni valeur", async () => {
    await setup();
    await post(entry("whoami", { resolved: "whoami" }), { "User-Agent": "UA-espion/9.9", "X-Forwarded-For": "203.0.113.77" });
    const tables = (ctx.db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all() as Array<{ name: string }>).map((t) => t.name);
    const table = tables.find((t) => /terminal_history|history/.test(t));
    expect(table, `table d'historique introuvable parmi ${tables.join(",")}`).toBeTruthy();
    const cols = (ctx.db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>).map((c) => c.name.toLowerCase());
    for (const c of cols) expect(c).not.toMatch(/ip|agent|ua$|^ua_|forwarded|host/);
    const rows = JSON.stringify(ctx.db.prepare(`SELECT * FROM ${table}`).all());
    expect(rows).not.toContain("203.0.113.77");
    expect(rows).not.toContain("127.0.0.1");
    expect(rows).not.toContain("UA-espion");
  });

  it("limiteur dédié : 429 au-delà de la limite ; route exclue du limiteur global", async () => {
    await setup({ rateLimits: { terminalHistory: { windowMs: 60_000, max: 3 }, global: { windowMs: 60_000, max: 2 } } });
    for (let i = 0; i < 3; i++) expect((await post(entry(`c${i}`))).status, `POST n°${i + 1}`).toBe(204);
    expectApiError(await post(entry("trop")), 429, "RATE_LIMITED");
  });

  it("limite par défaut : 60 / 10 min / IP (61e → 429) et le global n'est pas consommé", async () => {
    // Limite réelle (non relâchée) pour cette route ; global très bas pour vérifier l'exclusion.
    await setup({ rateLimits: { terminalHistory: { windowMs: 10 * 60_000, max: 60 }, global: { windowMs: 60_000, max: 5 } } });
    for (let i = 0; i < 60; i++) expect((await post(entry(`c${i}`))).status, `POST n°${i + 1}`).toBe(204);
    expectApiError(await post(entry("61")), 429, "RATE_LIMITED");
    expect((await request(ctx.app).get("/api/health")).status).toBe(200);
  });
});

describe("GET /api/terminal/history — admin", () => {
  async function seedEntries(auth: { Authorization: string }, clock: { t: number }) {
    const days = ["2026-10-01T10:00:00Z", "2026-10-02T10:00:00Z", "2026-10-03T10:00:00Z"];
    const inputs = [["projets", "projets"], ["sudo rm -rf", "sudo"], ["Bonjour", null], ["PROJETS", "projets"], ["xyz", null]] as const;
    let i = 0;
    for (const [input, resolved] of inputs) {
      clock.t = Date.parse(days[i % 3]) + i * 1000;
      expect((await post(entry(input, { resolved }))).status).toBe(204);
      i++;
    }
    return auth;
  }

  it("401 sans jeton ; tri createdAt DESC ; pagination (limit, page, total) ; q insensible à la casse ; unknown=true ; from/to", async () => {
    const clock = { t: Date.parse("2026-10-01T10:00:00Z") };
    const auth = await setup({ now: () => new Date(clock.t) });
    await seedEntries(auth, clock);
    clock.t = Date.parse("2026-10-05T10:00:00Z");
    expectApiError(await request(ctx.app).get(BASE), 401, "UNAUTHORIZED");

    const all = (await request(ctx.app).get(BASE).set(auth)).body;
    expect(all.total).toBe(5);
    const dates = all.items.map((e: { createdAt: string }) => Date.parse(e.createdAt));
    expect([...dates].sort((a, b) => b - a)).toEqual(dates);

    const p1 = (await request(ctx.app).get(`${BASE}?limit=2&page=1`).set(auth)).body;
    const p3 = (await request(ctx.app).get(`${BASE}?limit=2&page=3`).set(auth)).body;
    expect(p1.items).toHaveLength(2);
    expect(p3.items).toHaveLength(1);
    expect(p1).toMatchObject({ total: 5, page: 1, limit: 2 });

    const q = (await request(ctx.app).get(`${BASE}?q=projets`).set(auth)).body;
    expect(q.items.map((e: { input: string }) => e.input).sort()).toEqual(["PROJETS", "projets"]);
    const unknown = (await request(ctx.app).get(`${BASE}?unknown=true`).set(auth)).body;
    expect(unknown.items.every((e: { resolved: unknown }) => e.resolved === null)).toBe(true);
    expect(unknown.total).toBe(2);
    const range = (await request(ctx.app).get(`${BASE}?from=2026-10-02&to=2026-10-02`).set(auth)).body;
    // i % 3 : 02/10 ← entrées n°1 (« sudo rm -rf ») et n°4 (« xyz »).
    expect(range.items.map((e: { input: string }) => e.input).sort()).toEqual(["sudo rm -rf", "xyz"]);
  });

  it.each([["limit=101"], ["limit=0"], ["page=0"], ["from=2026-13-01"], ["to=hier"], ["unknown=oui"]])("query invalide %s → 400", async (q) => {
    const auth = await setup();
    expectApiError(await request(ctx.app).get(`${BASE}?${q}`).set(auth), 400, "VALIDATION_ERROR");
  });
});

describe("GET /api/terminal/history.csv — admin", () => {
  it("CSV : en-têtes HTTP, BOM, en-tête de colonnes, anti-injection, filtres appliqués ; 401 sans jeton", async () => {
    const auth = await setup();
    for (const input of ["=SUM(A1)", "+1", "-2", "@cmd", "\tTab", "\rCR", 'avec "guillemets", virgule', "normal"]) {
      expect((await post(entry(input))).status).toBe(204);
    }
    expectApiError(await request(ctx.app).get(`${BASE}.csv`), 401, "UNAUTHORIZED");
    const res = await request(ctx.app).get(`${BASE}.csv`).set(auth).buffer(true).parse((r, cb) => {
      const chunks: Buffer[] = [];
      r.on("data", (c: Buffer) => chunks.push(c));
      r.on("end", () => cb(null, Buffer.concat(chunks)));
    });
    expect(res.status).toBe(200);
    expect(String(res.headers["content-type"])).toMatch(/^text\/csv; charset=utf-8/i);
    expect(String(res.headers["content-disposition"])).toBe('attachment; filename="terminal-history.csv"');
    const buf = res.body as Buffer;
    expect([...buf.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    const text = buf.subarray(3).toString("utf8");
    expect(text.split(/\r?\n/)[0]).toBe("id,createdAt,sessionId,input,resolved");
    for (const danger of ["=SUM(A1)", "+1", "-2", "@cmd"]) {
      expect(text).toContain(`'${danger}`);
      expect(text).not.toMatch(new RegExp(`(^|,|")${danger.replace(/[+()=]/g, "\\$&")}`, "m"));
    }
    expect(text).toContain("'\tTab");
    expect(text).toContain('"avec ""guillemets"", virgule"');
    const filtered = await request(ctx.app).get(`${BASE}.csv?q=normal`).set(auth).buffer(true);
    const lines = filtered.text.replace(/^﻿/, "").trim().split(/\r?\n/);
    expect(lines).toHaveLength(2);
  });
});

describe("DELETE /api/terminal/history — admin", () => {
  it("sans paramètre → 400 ; plage from/to → { deleted } ; all=true vide tout ; 401", async () => {
    const clock = { t: Date.parse("2026-10-01T10:00:00Z") };
    const auth = await setup({ now: () => new Date(clock.t) });
    for (const d of ["2026-10-01", "2026-10-02", "2026-10-03", "2026-10-04"]) {
      clock.t = Date.parse(`${d}T10:00:00Z`);
      expect((await post(entry(d))).status).toBe(204);
    }
    expectApiError(await request(ctx.app).delete(BASE).set(auth), 400, "VALIDATION_ERROR");
    expectApiError(await request(ctx.app).delete(`${BASE}?all=true`), 401, "UNAUTHORIZED");
    const r = await request(ctx.app).delete(`${BASE}?from=2026-10-02&to=2026-10-03`).set(auth);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body).toEqual({ deleted: 2 });
    const left = (await request(ctx.app).get(BASE).set(auth)).body.items.map((e: { input: string }) => e.input).sort();
    expect(left).toEqual(["2026-10-01", "2026-10-04"]);
    expect((await request(ctx.app).delete(`${BASE}?to=2026-10-01`).set(auth)).body).toEqual({ deleted: 1 });
    expect((await request(ctx.app).delete(`${BASE}?all=true`).set(auth)).body).toEqual({ deleted: 1 });
    expect((await request(ctx.app).get(BASE).set(auth)).body.total).toBe(0);
    expectApiError(await request(ctx.app).delete(`${BASE}?all=oui`).set(auth), 400, "VALIDATION_ERROR");
  });
});

describe("Conservation 90 jours", () => {
  it("purge au démarrage (horloge injectée) : > 90 j supprimées, récentes conservées", async () => {
    const clock = { t: Date.parse("2026-01-01T10:00:00Z") };
    await setup({ now: () => new Date(clock.t) });
    expect((await post(entry("ancienne"))).status).toBe(204);
    clock.t += 80 * DAY;
    expect((await post(entry("récente"))).status).toBe(204);
    clock.t += 15 * DAY; // ancienne : 95 j ; récente : 15 j

    // Nouveau démarrage sur la même base avec l'horloge avancée.
    const app2 = createApp({ config: ctx.config, db: ctx.db, now: () => new Date(clock.t) });
    const auth2 = bearer(await login(app2));
    await new Promise((r) => setTimeout(r, 50));
    const items = (await request(app2).get(BASE).set(auth2)).body.items.map((e: { input: string }) => e.input);
    expect(items).toEqual(["récente"]);
  });
});

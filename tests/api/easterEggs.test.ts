import { cpSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import request from "supertest";
import { afterEach, describe, expect, it } from "vitest";
import { loadConfig } from "../../server/src/config/env.js";
import { openDb } from "../../server/src/db/connection.js";
import { migrate } from "../../server/src/db/migrate.js";
import { seedTerminalCommands } from "../../server/src/db/seed.js";
import { ISO_RE, baseEnv, bearer, buildApp, detailPaths, expectApiError, login } from "./helpers.js";

/** Q32 — API v1.10 §6 decies : easter eggs (CRUD, validations, unicité croisée avec le Terminal, hits) + `cv download` réservé. */

const BASE = "/api/easter-eggs";
const TERM = "/api/terminal/commands";
const KONAMI = ["ArrowUp", "ArrowUp", "ArrowDown", "ArrowDown", "ArrowLeft", "ArrowRight", "ArrowLeft", "ArrowRight", "b", "a"];
const ADMIN_KEYS = ["createdAt", "description", "enabled", "frequency", "hitCount", "id", "lastHitAt", "name", "steps", "trigger", "updatedAt"];
const PUBLIC_KEYS = ["description", "frequency", "id", "steps", "trigger"];

let ctx: ReturnType<typeof buildApp>;
let auth: { Authorization: string };
afterEach(() => ctx?.cleanup());

async function setup(opts: Parameters<typeof buildApp>[0] = {}) {
  ctx = buildApp(opts);
  seedTerminalCommands(ctx.db); // commandes seed (konami…) ; les eggs seed viennent de la migration 018
  auth = bearer(await login(ctx.app));
}
const print = (...lines: string[]) => ({ type: "print", lines });
const step = (action: unknown = print("coucou"), delayMs = 0) => ({ action, delayMs });
const egg = (trigger: unknown, extra: Record<string, unknown> = {}) => ({ name: "Test", trigger, steps: [step()], ...extra });
const create = (body: unknown) => request(ctx.app).post(BASE).set(auth).send(body as object);
const update = (id: number, body: unknown) => request(ctx.app).patch(`${BASE}/${id}`).set(auth).send(body as object);
const hit = (id: number, headers: Record<string, string> = {}) => request(ctx.app).post(`${BASE}/${id}/hits`).set(headers).send();
const adminList = async () => (await request(ctx.app).get(`${BASE}?status=all`).set(auth)).body.items as Array<Record<string, any>>;
const get = async (id: number) => (await adminList()).find((e) => e.id === id)!;

/** Supprime tout le seed pour partir d'une table vide (les tests de seed sont à part). */
async function wipe() {
  for (const e of await adminList()) expect((await request(ctx.app).delete(`${BASE}/${e.id}`).set(auth)).status).toBe(204);
}

describe("seed (CONTENT §13)", () => {
  it("6 eggs insérés sur base neuve, déclencheurs attendus ; commande seed `konami` sans trigger", async () => {
    await setup();
    const items = await adminList();
    expect(items.map((e) => e.name)).toEqual(["Code Konami", "Poisson d'avril", "Minuit", "Ressane", "Logo", "10ᵉ visite"]);
    const by = Object.fromEntries(items.map((e) => [e.name, e]));
    expect(by["Code Konami"].trigger).toEqual({ type: "keys", keys: KONAMI });
    expect(by["Code Konami"].steps.map((s: any) => s.action.type)).toEqual(["rain", "notify"]);
    expect(by["Poisson d'avril"]).toMatchObject({ frequency: "once", trigger: { type: "date", month: 4, day: 1, time: null } });
    expect(by["Minuit"].trigger).toMatchObject({ type: "date", time: "00:00", windowMin: 15 });
    expect(by["Ressane"].trigger).toEqual({ type: "word", word: "ressane" });
    expect(by["Ressane"].steps[0].action).toMatchObject({ type: "rain", style: "emoji", emoji: ["🎉", "✨", "🚀"], durationMs: 3000 });
    expect(by["Logo"].trigger).toEqual({ type: "clicks", targetId: "menubar:logo", count: 5, windowMs: 3000 });
    expect(by["10ᵉ visite"]).toMatchObject({ frequency: "once", trigger: { type: "visits", count: 10, mode: "equals" } });
    for (const e of items) expect(e).toMatchObject({ enabled: true, hitCount: 0, lastHitAt: null });

    const konami = ((await request(ctx.app).get(`${TERM}?status=all`).set(auth)).body.items as any[]).find((c) => c.name === "konami");
    expect(konami, "la commande konami garde son nom et son action").toBeTruthy();
    expect(konami.trigger).toBeNull();
  });
});

describe("CRUD admin", () => {
  it("POST 201 : forme exacte, défauts (description \"\", enabled, always, hidden true, windowMs 3000, windowMin 60, delayMs 0)", async () => {
    await setup();
    await wipe();
    const r = await create({ name: "Caché", trigger: { type: "terminal", command: "secret" }, steps: [{ action: print("chut") }] });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    expect(Object.keys(r.body).sort()).toEqual(ADMIN_KEYS);
    expect(r.body).toMatchObject({ name: "Caché", description: "", enabled: true, frequency: "always", hitCount: 0, lastHitAt: null });
    expect(r.body.trigger).toEqual({ type: "terminal", command: "secret", hidden: true });
    expect(r.body.steps).toEqual([{ action: { type: "print", lines: ["chut"] }, delayMs: 0 }]);
    expect(r.body.createdAt).toMatch(ISO_RE);
    expect(r.body.updatedAt).toMatch(ISO_RE);
    const c = await create(egg({ type: "clicks", targetId: "dock:finder", count: 3 }));
    expect(c.body.trigger.windowMs).toBe(3000);
    const d = await create(egg({ type: "date", month: 12, day: 25, time: null }));
    expect(d.body.trigger.windowMin).toBe(60);
  });

  it("PATCH partiel : trigger et steps remplacés entièrement ; 404 ; DELETE 204 puis 404 ; anonyme 401", async () => {
    await setup();
    await wipe();
    const { body } = await create(egg({ type: "word", word: "bonjour" }, { steps: [step(print("a")), step(print("b"), 500)] }));
    const p = await update(body.id, { steps: [step({ type: "effect", effect: "rainbow", durationMs: 2000 })] });
    expect(p.status, JSON.stringify(p.body)).toBe(200);
    expect(p.body.steps).toHaveLength(1);
    expect(p.body.trigger).toEqual({ type: "word", word: "bonjour" });
    const q = await update(body.id, { trigger: { type: "keys", keys: ["a", "b", "c"] } });
    expect(q.body.trigger).toEqual({ type: "keys", keys: ["a", "b", "c"] });
    expect(q.body.name).toBe("Test");
    expectApiError(await update(body.id, {}), 400, "VALIDATION_ERROR");
    expectApiError(await update(99999, { name: "x" }), 404, "NOT_FOUND");
    expectApiError(await request(ctx.app).post(BASE).send(egg({ type: "word", word: "anonyme" })), 401, "UNAUTHORIZED");
    expectApiError(await request(ctx.app).patch(`${BASE}/${body.id}`).send({ name: "x" }), 401, "UNAUTHORIZED");
    expectApiError(await request(ctx.app).delete(`${BASE}/${body.id}`), 401, "UNAUTHORIZED");
    expect((await request(ctx.app).delete(`${BASE}/${body.id}`).set(auth)).status).toBe(204);
    expectApiError(await request(ctx.app).delete(`${BASE}/${body.id}`).set(auth), 404, "NOT_FOUND");
  });

  it("GET public : activés seulement, sans hitCount/lastHitAt/name/enabled, tri id ASC ; admin status=enabled|all", async () => {
    await setup();
    await wipe();
    const a = (await create(egg({ type: "word", word: "alpha" }))).body;
    const b = (await create(egg({ type: "word", word: "bravo" }, { enabled: false }))).body;
    const c = (await create(egg({ type: "word", word: "charlie" }))).body;
    const pub = await request(ctx.app).get(BASE);
    expect(pub.status).toBe(200);
    expect(pub.body.items.map((e: any) => e.id)).toEqual([a.id, c.id]);
    for (const e of pub.body.items) expect(Object.keys(e).sort()).toEqual(PUBLIC_KEYS);
    expect(JSON.stringify(pub.body)).not.toMatch(/hitCount|lastHitAt/);
    const all = await request(ctx.app).get(BASE).set(auth);
    expect(all.body.items.map((e: any) => e.id), "admin : défaut status=all").toEqual([a.id, b.id, c.id]);
    const en = await request(ctx.app).get(`${BASE}?status=enabled`).set(auth);
    expect(en.body.items.map((e: any) => e.id)).toEqual([a.id, c.id]);
    for (const e of en.body.items) expect(Object.keys(e).sort()).toEqual(ADMIN_KEYS);
  });

  it("100 eggs maximum : 101e → 400 path \"\" « Nombre maximal d'easter eggs atteint. »", async () => {
    await setup();
    const n = (await adminList()).length;
    for (let i = n; i < 100; i++) expect((await create(egg({ type: "word", word: `mot${i}x` }))).status, `egg n°${i + 1}`).toBe(201);
    const r = await create(egg({ type: "word", word: "debordement" }));
    expectApiError(r, 400, "VALIDATION_ERROR");
    expect(r.body.error.details).toContainEqual({ path: "", message: "Nombre maximal d'easter eggs atteint." });
  });
});

describe("validations (400)", () => {
  const bad: Array<[string, unknown, string]> = [
    ["name vide", { ...egg({ type: "word", word: "abc" }), name: "" }, "name"],
    ["name > 60", { ...egg({ type: "word", word: "abc" }), name: "n".repeat(61) }, "name"],
    ["description > 200", egg({ type: "word", word: "abc" }, { description: "d".repeat(201) }), "description"],
    ["frequency inconnue", egg({ type: "word", word: "abc" }, { frequency: "never" }), "frequency"],
    ["steps vide", egg({ type: "word", word: "abc" }, { steps: [] }), "steps"],
    ["steps > 10", egg({ type: "word", word: "abc" }, { steps: Array.from({ length: 11 }, () => step()) }), "steps"],
    ["delayMs > 60000", egg({ type: "word", word: "abc" }, { steps: [step(print("x"), 60001)] }), "steps.0.delayMs"],
    ["delayMs < 0", egg({ type: "word", word: "abc" }, { steps: [step(print("x"), -1)] }), "steps.0.delayMs"],
    ["action sequence refusée", egg({ type: "word", word: "abc" }, { steps: [step({ type: "sequence", steps: [print("x")] })] }), "steps.0.action"],
    ["trigger inconnu", egg({ type: "voice", phrase: "abc" }), "trigger"],
    ["terminal nom invalide", egg({ type: "terminal", command: "Pas Bon!" }), "trigger.command"],
    ["terminal nom réservé help", egg({ type: "terminal", command: "help" }), "trigger.command"],
    ["terminal nom réservé cv download", egg({ type: "terminal", command: "cv download" }), "trigger.command"],
    ["keys 1 touche", egg({ type: "keys", keys: ["a"] }), "trigger.keys"],
    ["keys > 16", egg({ type: "keys", keys: Array.from({ length: 17 }, () => "a") }), "trigger.keys"],
    ["keys touche hors alphabet", egg({ type: "keys", keys: ["a", "Enter"] }), "trigger.keys.1"],
    ["word trop court", egg({ type: "word", word: "ab" }), "trigger.word"],
    ["word majuscules", egg({ type: "word", word: "Ressane" }), "trigger.word"],
    ["word > 32", egg({ type: "word", word: "a".repeat(33) }), "trigger.word"],
    ["clicks targetId invalide", egg({ type: "clicks", targetId: "window:x", count: 3 }), "trigger.targetId"],
    ["clicks count 1", egg({ type: "clicks", targetId: "app:cv", count: 1 }), "trigger.count"],
    ["clicks count 51", egg({ type: "clicks", targetId: "app:cv", count: 51 }), "trigger.count"],
    ["clicks windowMs 499", egg({ type: "clicks", targetId: "app:cv", count: 3, windowMs: 499 }), "trigger.windowMs"],
    ["clicks windowMs 10001", egg({ type: "clicks", targetId: "app:cv", count: 3, windowMs: 10001 }), "trigger.windowMs"],
    ["date tout null", egg({ type: "date", month: null, day: null, time: null }), "trigger"],
    ["date 31 février", egg({ type: "date", month: 2, day: 31, time: null }), "trigger"],
    ["date 31 avril", egg({ type: "date", month: 4, day: 31, time: null }), "trigger"],
    ["date 31 juin", egg({ type: "date", month: 6, day: 31, time: null }), "trigger"],
    ["date 31 septembre", egg({ type: "date", month: 9, day: 31, time: null }), "trigger"],
    ["date 31 novembre", egg({ type: "date", month: 11, day: 31, time: null }), "trigger"],
    ["date mois 13", egg({ type: "date", month: 13, day: 1, time: null }), "trigger.month"],
    ["date jour 0", egg({ type: "date", month: 1, day: 0, time: null }), "trigger.day"],
    ["date heure 24:00", egg({ type: "date", month: null, day: null, time: "24:00" }), "trigger.time"],
    ["date heure 9:5", egg({ type: "date", month: null, day: null, time: "9:5" }), "trigger.time"],
    ["date windowMin 0", egg({ type: "date", month: 1, day: 1, time: null, windowMin: 0 }), "trigger.windowMin"],
    ["date windowMin 1441", egg({ type: "date", month: 1, day: 1, time: null, windowMin: 1441 }), "trigger.windowMin"],
    ["visits count 0", egg({ type: "visits", count: 0, mode: "equals" }), "trigger.count"],
    ["visits count 10001", egg({ type: "visits", count: 10001, mode: "every" }), "trigger.count"],
    ["visits mode inconnu", egg({ type: "visits", count: 3, mode: "after" }), "trigger.mode"],
    ["rain emoji sans emoji", egg({ type: "word", word: "abc" }, { steps: [step({ type: "rain", style: "emoji", emoji: [], durationMs: 1000 })] }), "steps.0.action"],
    ["rain durationMs 15001", egg({ type: "word", word: "abc" }, { steps: [step({ type: "rain", style: "confetti", emoji: [], durationMs: 15001 })] }), "steps.0.action"],
    ["notify title vide", egg({ type: "word", word: "abc" }, { steps: [step({ type: "notify", title: "", body: "", iconUrl: null, durationMs: 5000 })] }), "steps.0.action"],
    ["notify iconUrl javascript:", egg({ type: "word", word: "abc" }, { steps: [step({ type: "notify", title: "t", body: "", iconUrl: "javascript:alert(1)", durationMs: 5000 })] }), "steps.0.action"],
    ["wallpaper scene sans scene", egg({ type: "word", word: "abc" }, { steps: [step({ type: "wallpaper", mode: "scene", scene: null, url: null, durationMs: null })] }), "steps.0.action"],
    ["wallpaper image http:", egg({ type: "word", word: "abc" }, { steps: [step({ type: "wallpaper", mode: "image", scene: null, url: "http://x.test/a.png", durationMs: null })] }), "steps.0.action"],
    ["sound volume 2", egg({ type: "word", word: "abc" }, { steps: [step({ type: "sound", url: "/uploads/a.mp3", volume: 2 })] }), "steps.0.action"],
    ["sound url ../", egg({ type: "word", word: "abc" }, { steps: [step({ type: "sound", url: "/uploads/../.env", volume: 1 })] }), "steps.0.action"],
    ["splash text > 500", egg({ type: "word", word: "abc" }, { steps: [step({ type: "splash", title: "t", text: "x".repeat(501), theme: "dark", durationMs: null })] }), "steps.0.action"],
    // R-05 : fichiers du site seulement pour sound / wallpaper / notify.iconUrl ; pas d'open-url sur déclencheur automatique
    ["R-05 sound https://", egg({ type: "word", word: "abc" }, { steps: [step({ type: "sound", url: "https://cdn.test/a.mp3", volume: 1 })] }), "steps.0.action"],
    ["R-05 wallpaper image https://", egg({ type: "word", word: "abc" }, { steps: [step({ type: "wallpaper", mode: "image", scene: null, url: "https://cdn.test/a.png", durationMs: null })] }), "steps.0.action"],
    ["R-05 wallpaper video https://", egg({ type: "word", word: "abc" }, { steps: [step({ type: "wallpaper", mode: "video", scene: null, url: "https://cdn.test/a.mp4", durationMs: null })] }), "steps.0.action"],
    ["R-05 notify iconUrl https://", egg({ type: "word", word: "abc" }, { steps: [step({ type: "notify", title: "t", body: "", iconUrl: "https://cdn.test/i.png", durationMs: 5000 })] }), "steps.0.action"],
    ["R-05 open-url avec déclencheur date", egg({ type: "date", month: 1, day: 1, time: null }, { steps: [step(print("x")), step({ type: "open-url", url: "https://exemple.org/", inSafari: false })] }), "steps.1.action"],
    ["R-05 open-url avec déclencheur visits", egg({ type: "visits", count: 3, mode: "every" }, { steps: [step({ type: "open-url", url: "https://exemple.org/", inSafari: true })] }), "steps.0.action"],
    ["splash theme inconnu", egg({ type: "word", word: "abc" }, { steps: [step({ type: "splash", title: "t", text: "", theme: "neon", durationMs: null })] }), "steps.0.action"],
  ];
  it.each(bad)("%s → 400 (détail sous %s)", async (_l, body, p) => {
    await setup();
    const r = await create(body);
    expectApiError(r, 400, "VALIDATION_ERROR");
    expect(detailPaths(r).some((d) => d === p || d.startsWith(`${p}.`)), `${detailPaths(r).join(", ")} ⊉ ${p}`).toBe(true);
  });

  it("valeurs limites acceptées : 29 février, 31 janvier, 23:59, windowMs 500/10000, count 2/50, 10 étapes, nouvelles actions", async () => {
    await setup();
    await wipe();
    const ok = [
      egg({ type: "date", month: 2, day: 29, time: null }),
      egg({ type: "date", month: 1, day: 31, time: "23:59", windowMin: 1440 }),
      egg({ type: "date", month: null, day: 15, time: null, windowMin: 1 }),
      egg({ type: "clicks", targetId: "widget:visitors", count: 2, windowMs: 500 }),
      egg({ type: "clicks", targetId: "menubar:logo", count: 50, windowMs: 10000 }),
      egg({ type: "keys", keys: ["x", "y"] }),
      egg({ type: "visits", count: 10000, mode: "every" }),
      // R-05 : open-url reste permis pour un déclencheur volontaire (mot, touches, clics, terminal)
      egg({ type: "word", word: "ouvrir" }, { steps: [step({ type: "open-url", url: "https://exemple.org/", inSafari: true })] }),
      egg({ type: "terminal", command: "ouvre-site" }, { steps: [step({ type: "open-url", url: "https://exemple.org/", inSafari: false })] }),
      egg({ type: "word", word: "assets" }, { steps: [step({ type: "wallpaper", mode: "image", scene: null, url: "/assets/fond.webp", durationMs: null }), step({ type: "notify", title: "t", body: "", iconUrl: "/uploads/i.png", durationMs: 5000 })] }),
      egg({ type: "word", word: "abc" }, { steps: Array.from({ length: 10 }, (_, i) => step(print(`l${i}`), 60000)) }),
      egg({ type: "word", word: "actions" }, {
        steps: [
          step({ type: "rain", style: "emoji", emoji: ["🎉"], durationMs: 500 }),
          step({ type: "notify", title: "t", body: "", iconUrl: null, durationMs: 2000 }),
          step({ type: "wallpaper", mode: "scene", scene: "city-night", url: null, durationMs: 1000 }),
          step({ type: "sound", url: "/uploads/son.mp3", volume: 0 }),
          step({ type: "splash", title: "t", text: "", theme: "accent", durationMs: 30000 }),
          step({ type: "open-app", appId: "snake" }),
        ],
      }),
    ];
    for (const b of ok) {
      const r = await create(b);
      expect(r.status, JSON.stringify(r.body)).toBe(201);
    }
  });

  it("textes conservés tels quels (jamais interprétés) : balises stockées comme texte", async () => {
    await setup();
    const r = await create(egg({ type: "word", word: "xssxss" }, { steps: [step({ type: "splash", title: "<img src=x onerror=alert(1)>", text: "<script>x</script>", theme: "dark", durationMs: null })] }));
    expect(r.status).toBe(201);
    expect(r.body.steps[0].action.title).toBe("<img src=x onerror=alert(1)>");
  });
});

describe("unicité croisée egg ↔ Terminal (409)", () => {
  it("terminal.command = nom ou alias d'une commande Terminal → COMMAND_TAKEN (trigger.command)", async () => {
    await setup();
    await request(ctx.app).post(TERM).set(auth).send({ name: "bonjour", aliases: ["salut"], action: print("x") });
    for (const command of ["bonjour", "salut", "projets"]) {
      const r = await create(egg({ type: "terminal", command }));
      expectApiError(r, 409, "COMMAND_TAKEN");
      expect(detailPaths(r)).toContain("trigger.command");
    }
  });

  it("deux eggs terminal sur le même nom → COMMAND_TAKEN ; PATCH de l'egg sur son propre nom autorisé", async () => {
    await setup();
    const a = (await create(egg({ type: "terminal", command: "cachette" }))).body;
    expectApiError(await create(egg({ type: "terminal", command: "cachette" })), 409, "COMMAND_TAKEN");
    expect((await update(a.id, { trigger: { type: "terminal", command: "cachette", hidden: false } })).status).toBe(200);
  });

  it("réciproque : créer / renommer / aliaser une commande Terminal sur le nom d'un egg → COMMAND_TAKEN", async () => {
    await setup();
    await create(egg({ type: "terminal", command: "trappe" }));
    expectApiError(await request(ctx.app).post(TERM).set(auth).send({ name: "trappe", action: print("x") }), 409, "COMMAND_TAKEN");
    expectApiError(await request(ctx.app).post(TERM).set(auth).send({ name: "autre", aliases: ["trappe"], action: print("x") }), 409, "COMMAND_TAKEN");
    const c = (await request(ctx.app).post(TERM).set(auth).send({ name: "libre", action: print("x") })).body;
    expectApiError(await request(ctx.app).patch(`${TERM}/${c.id}`).set(auth).send({ name: "trappe" }), 409, "COMMAND_TAKEN");
  });

  it("keys / word identiques à un autre egg → TRIGGER_TAKEN (path trigger) ; PATCH sur soi-même autorisé", async () => {
    await setup();
    await wipe();
    const k = (await create(egg({ type: "keys", keys: ["a", "b", "c"] }))).body;
    const r = await create(egg({ type: "keys", keys: ["a", "b", "c"] }));
    expectApiError(r, 409, "TRIGGER_TAKEN");
    expect(detailPaths(r)).toContain("trigger");
    expect((await create(egg({ type: "keys", keys: ["a", "b", "d"] }))).status).toBe(201);
    await create(egg({ type: "word", word: "pizza" }));
    expectApiError(await create(egg({ type: "word", word: "pizza" })), 409, "TRIGGER_TAKEN");
    expect((await update(k.id, { trigger: { type: "keys", keys: ["a", "b", "c"] } })).status).toBe(200);
  });

  it("le seed Konami prend la séquence : un 2e egg Konami → TRIGGER_TAKEN ; keys = trigger d'une commande Terminal → TRIGGER_TAKEN", async () => {
    await setup();
    expectApiError(await create(egg({ type: "keys", keys: KONAMI })), 409, "TRIGGER_TAKEN");
    await request(ctx.app).post(TERM).set(auth).send({ name: "raccourci", action: print("x"), trigger: ["q", "w", "e"] });
    expectApiError(await create(egg({ type: "keys", keys: ["q", "w", "e"] })), 409, "TRIGGER_TAKEN");
  });

  it("réciproque : TerminalCommand.trigger = keys d'un egg → TRIGGER_TAKEN (POST et PATCH)", async () => {
    await setup();
    await create(egg({ type: "keys", keys: ["z", "x", "z"] }));
    expectApiError(await request(ctx.app).post(TERM).set(auth).send({ name: "copie", action: print("x"), trigger: ["z", "x", "z"] }), 409, "TRIGGER_TAKEN");
    const c = (await request(ctx.app).post(TERM).set(auth).send({ name: "copie2", action: print("x") })).body;
    expectApiError(await request(ctx.app).patch(`${TERM}/${c.id}`).set(auth).send({ trigger: KONAMI }), 409, "TRIGGER_TAKEN");
  });
});

describe("POST /api/easter-eggs/:id/hits — public", () => {
  it("204 sans corps ; hitCount +1, lastHitAt ISO ; rien d'autre stocké (ni IP, ni UA)", async () => {
    await setup();
    const id = (await create(egg({ type: "word", word: "compteur" }))).body.id;
    const r = await hit(id, { "User-Agent": "UA-espion/1.0", "X-Forwarded-For": "203.0.113.50" });
    expect(r.status, r.text).toBe(204);
    expect(r.text).toBe("");
    await hit(id);
    const e = await get(id);
    expect(e.hitCount).toBe(2);
    expect(e.lastHitAt).toMatch(ISO_RE);
    const tables = (ctx.db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all() as Array<{ name: string }>).map((t) => t.name);
    const dump = JSON.stringify(tables.map((t) => ctx.db.prepare(`SELECT * FROM "${t}"`).all()));
    expect(dump).not.toContain("UA-espion");
    expect(dump).not.toContain("203.0.113.50");
    const cols = (ctx.db.prepare("PRAGMA table_info(easter_eggs)").all() as Array<{ name: string }>).map((c) => c.name.toLowerCase());
    for (const c of cols) expect(c).not.toMatch(/(^|_)ip($|_)|agent|^ua($|_)|visitor/);
  });

  it("egg absent ou désactivé → 404 sans comptage", async () => {
    await setup();
    const id = (await create(egg({ type: "word", word: "eteint" }, { enabled: false }))).body.id;
    expectApiError(await hit(id), 404, "NOT_FOUND");
    expectApiError(await hit(999999), 404, "NOT_FOUND");
    expect((await get(id)).hitCount).toBe(0);
  });

  it("jeton admin valide → 204 sans comptage", async () => {
    await setup();
    const id = (await create(egg({ type: "word", word: "admin" }))).body.id;
    expect((await hit(id, auth)).status).toBe(204);
    expect((await get(id)).hitCount).toBe(0);
    expect((await get(id)).lastHitAt).toBeNull();
  });

  it("DELETE /:id/hits (admin) : remise à zéro → 200 EasterEgg ; anonyme 401 ; absent 404", async () => {
    await setup();
    const id = (await create(egg({ type: "word", word: "remise" }))).body.id;
    await hit(id);
    expectApiError(await request(ctx.app).delete(`${BASE}/${id}/hits`), 401, "UNAUTHORIZED");
    const r = await request(ctx.app).delete(`${BASE}/${id}/hits`).set(auth);
    expect(r.status).toBe(200);
    expect(Object.keys(r.body).sort()).toEqual(ADMIN_KEYS);
    expect(r.body).toMatchObject({ id, hitCount: 0, lastHitAt: null });
    expectApiError(await request(ctx.app).delete(`${BASE}/999999/hits`).set(auth), 404, "NOT_FOUND");
  });

  it("limiteur eggHit : 429 au-delà ; route exclue du limiteur global", async () => {
    await setup({ rateLimits: { eggHit: { windowMs: 60_000, max: 3 }, global: { windowMs: 60_000, max: 2 } } });
    const id = (await adminList())[0].id;
    for (let i = 0; i < 3; i++) expect((await hit(id)).status, `hit n°${i + 1}`).toBe(204);
    expectApiError(await hit(id), 429, "RATE_LIMITED");
  });

  it("limite par défaut : 30 / 10 min / IP", async () => {
    expect((loadConfig(baseEnv()).rateLimits as Record<string, unknown>).eggHit).toEqual({ windowMs: 10 * 60_000, max: 30 });
  });
});

describe("Terminal : `cv download` réservé, nouvelles actions (v1.10)", () => {
  it("nom ou alias `cv download` → 400 ; `cv` seul et `cv downloads` restent autorisés", async () => {
    await setup();
    const r = await request(ctx.app).post(TERM).set(auth).send({ name: "cv download", action: print("x") });
    expectApiError(r, 400, "VALIDATION_ERROR");
    expect(detailPaths(r)).toContain("name");
    const a = await request(ctx.app).post(TERM).set(auth).send({ name: "telecharger", aliases: ["cv download"], action: print("x") });
    expectApiError(a, 400, "VALIDATION_ERROR");
    expect((await request(ctx.app).post(TERM).set(auth).send({ name: "cv downloads", action: print("x") })).status).toBe(201);
  });

  it("actions rain / notify / wallpaper / sound / splash acceptées en commande et dans une sequence", async () => {
    await setup();
    const actions = [
      { type: "rain", style: "confetti", emoji: [], durationMs: 4000 },
      { type: "notify", title: "Salut", body: "Corps", iconUrl: null, durationMs: 5000 },
      { type: "wallpaper", mode: "image", scene: null, url: "/uploads/fond.webp", durationMs: 600000 },
      { type: "sound", url: "/uploads/son.mp3", volume: 0.5 },
      { type: "splash", title: "Titre", text: "Texte", theme: "light", durationMs: 1000 },
    ];
    for (const [i, action] of actions.entries()) {
      const r = await request(ctx.app).post(TERM).set(auth).send({ name: `act${i}`, action });
      expect(r.status, JSON.stringify(r.body)).toBe(201);
      expect(r.body.action).toMatchObject(action);
    }
    const s = await request(ctx.app).post(TERM).set(auth).send({ name: "enchaine", action: { type: "sequence", steps: actions } });
    expect(s.status, JSON.stringify(s.body)).toBe(201);
  });

  it("migration : une commande existante `cv download` est renommée `cv download-old`", async () => {
    const src = path.join(path.dirname(fileURLToPath(import.meta.url)), "../../server/src/db/migrations");
    const files = readdirSync(src).filter((f) => /^\d+_.+\.sql$/.test(f)).sort();
    const before = files.filter((f) => Number(f.slice(0, 3)) < 18);
    expect(files.some((f) => f.startsWith("018_")), "migration 018 présente").toBe(true);
    const partial = mkdtempSync(path.join(tmpdir(), "mig-"));
    try {
      for (const f of before) cpSync(path.join(src, f), path.join(partial, f));
      const db = openDb(":memory:");
      migrate(db, partial);
      const now = new Date().toISOString();
      db.prepare("INSERT INTO terminal_commands (name, aliases, description, action, created_at, updated_at) VALUES (?, ?, '', ?, ?, ?)").run("cv download", "[]", JSON.stringify(print("ancien")), now, now);
      db.prepare("INSERT INTO terminal_commands (name, aliases, description, action, created_at, updated_at) VALUES (?, ?, '', ?, ?, ?)").run("telecharge", JSON.stringify(["cv download", "dl"]), JSON.stringify(print("alias")), now, now);
      migrate(db, src);
      const rows = db.prepare("SELECT name, aliases FROM terminal_commands WHERE name IN ('cv download', 'cv download-old', 'telecharge')").all() as Array<{ name: string; aliases: string }>;
      const names = rows.map((r) => r.name);
      expect(names).toContain("cv download-old");
      expect(names).not.toContain("cv download");
      const aliased = rows.find((r) => r.name === "telecharge");
      expect(JSON.parse(aliased!.aliases), "alias `cv download` retiré (ou renommé)").not.toContain("cv download");
      db.close();
    } finally {
      rmSync(partial, { recursive: true, force: true });
    }
  });
});

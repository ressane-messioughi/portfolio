import request from "supertest";
import { afterEach, describe, expect, it } from "vitest";
import { seedTerminalCommands } from "../../server/src/db/seed.js";
import { ISO_RE, bearer, buildApp, detailPaths, expectApiError, login } from "./helpers.js";

/**
 * Q39 — API v1.11 révisée §6 quattuordecies : indices Fibonacci `/api/hints` (AUCUN seed, `value` libre 0..1e9, index unique → 409 `index`,
 * 30 max, `menubar` refusé), nouveaux déclencheurs d'eggs `geo` (R-37 : public arrondi à 2 décimales, rayon ≥ 1) et `fibonacci`
 * (unique → 409 `trigger`), action `hint`, seed des commandes `skull` et `rcode`, intégrée réservée `geo`.
 */

const BASE = "/api/hints";
const EGGS = "/api/easter-eggs";
const KEYS = ["createdAt", "id", "index", "location", "published", "text", "updatedAt", "value"];
const LOCATIONS = ["boot", "desktop", "dock", "terminal", "maps", "earth", "skull", "wallpaper", "about", "cv", "projects", "blog", "safari", "spotlight", "assistant", "notes", "music", "quicktime", "games"];

let ctx: ReturnType<typeof buildApp>;
let auth: { Authorization: string };
afterEach(() => ctx?.cleanup());
async function setup() {
  ctx = buildApp();
  auth = bearer(await login(ctx.app));
}
const adminList = async () => (await request(ctx.app).get(`${BASE}?status=all`).set(auth)).body.items as Array<Record<string, any>>;
const create = (body: unknown) => request(ctx.app).post(BASE).set(auth).send(body as object);
const update = (id: number, body: unknown) => request(ctx.app).patch(`${BASE}/${id}`).set(auth).send(body as object);
const hint = (index: number, extra: Record<string, unknown> = {}) => ({ index, value: index, text: `Indice ${index}`, location: "boot", ...extra });

describe("seed v1.11", () => {
  it("aucun indice par défaut (admin et public)", async () => {
    await setup();
    expect(await adminList()).toEqual([]);
    const pub = await request(ctx.app).get(BASE);
    expect(pub.status).toBe(200);
    expect(pub.body).toEqual({ items: [] });
  });

  it("commandes Terminal `skull` (open-app skull) et `rcode` (open-app assistant) dans le seed", async () => {
    await setup();
    seedTerminalCommands(ctx.db); // seed des commandes (base neuve : appliqué au démarrage réel)
    const cmds = (await request(ctx.app).get("/api/terminal/commands?status=all").set(auth)).body.items as any[];
    const skull = cmds.find((c) => c.name === "skull");
    const rcode = cmds.find((c) => c.name === "rcode");
    expect(skull, "commande skull").toBeTruthy();
    expect(rcode, "commande rcode").toBeTruthy();
    expect(skull.action).toMatchObject({ type: "open-app", appId: "skull" });
    expect(rcode.action).toMatchObject({ type: "open-app", appId: "assistant" });
    expect(skull.description).toBe("Bras et main en 3D");
    expect(rcode.description).toBe("Ressane Code");
  });

  it("`geo` est une intégrée réservée : commande admin `geo` (nom ou alias) → 400 ; `geographie` autorisé", async () => {
    await setup();
    const action = { type: "print", lines: ["x"] };
    expect((await request(ctx.app).post("/api/terminal/commands").set(auth).send({ name: "geo", action })).status).toBe(400);
    expect((await request(ctx.app).post("/api/terminal/commands").set(auth).send({ name: "geoloc", aliases: ["geo"], action })).status).toBe(400);
    expect((await request(ctx.app).post("/api/terminal/commands").set(auth).send({ name: "geographie", action })).status).toBe(201);
  });
});

describe("CRUD admin", () => {
  it("POST 201 : forme exacte, value libre conservée telle quelle, published false par défaut", async () => {
    await setup();
    const r = await create(hint(12, { value: 7, location: "dock" }));
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    expect(Object.keys(r.body).sort()).toEqual(KEYS);
    expect(r.body).toMatchObject({ index: 12, value: 7, text: "Indice 12", location: "dock", published: false });
    expect(r.body.createdAt).toMatch(ISO_RE);
    expect(r.body.updatedAt).toMatch(ISO_RE);
  });

  it("value : bornes 0 et 1 000 000 000 acceptées ; PATCH value et index indépendants", async () => {
    await setup();
    const a = await create(hint(1, { value: 0 }));
    expect(a.status).toBe(201);
    expect((await create(hint(2, { value: 1_000_000_000 }))).body.value).toBe(1_000_000_000);
    const u = await update(a.body.id, { index: 5 });
    expect(u.status).toBe(200);
    expect(u.body).toMatchObject({ index: 5, value: 0 });
    expect((await update(a.body.id, { value: 8 })).body).toMatchObject({ index: 5, value: 8 });
  });

  it("index unique : doublon → 409 TRIGGER_TAKEN path index (POST et PATCH) ; PATCH sur son propre index autorisé", async () => {
    await setup();
    const a = (await create(hint(3))).body;
    const b = (await create(hint(4))).body;
    const dup = await create(hint(3));
    expectApiError(dup, 409, "TRIGGER_TAKEN");
    expect(detailPaths(dup)).toEqual(["index"]);
    const p = await update(b.id, { index: 3 });
    expectApiError(p, 409, "TRIGGER_TAKEN");
    expect(detailPaths(p)).toEqual(["index"]);
    expect((await update(a.id, { index: 3, text: "même index" })).status).toBe(200);
  });

  it("30 indices maximum (index 1..30 tous pris) : un 31e est refusé (400 path \"\" ou 409 index), rien n'est créé", async () => {
    await setup();
    for (let i = 1; i <= 30; i++) expect((await create(hint(i))).status, `indice ${i}`).toBe(201);
    const r = await create(hint(15));
    expect([400, 409]).toContain(r.status);
    if (r.status === 400) expect(detailPaths(r)).toEqual([""]);
    expect((await adminList()).length).toBe(30);
  });

  it("PATCH partiel ; 404 ; DELETE 204 puis 404 ; l'index est libéré", async () => {
    await setup();
    const h = (await create(hint(6, { location: "maps", published: true }))).body;
    const u = await update(h.id, { text: "Nouveau" });
    expect(u.body).toMatchObject({ text: "Nouveau", location: "maps", published: true, index: 6, value: 6 });
    expectApiError(await update(999999, { text: "x" }), 404, "NOT_FOUND");
    expect((await request(ctx.app).delete(`${BASE}/${h.id}`).set(auth)).status).toBe(204);
    expectApiError(await request(ctx.app).delete(`${BASE}/${h.id}`).set(auth), 404, "NOT_FOUND");
    expect((await create(hint(6))).status, "index libéré").toBe(201);
  });

  it("anonyme : écritures → 401", async () => {
    await setup();
    const id = (await create(hint(1))).body.id;
    expectApiError(await request(ctx.app).post(BASE).send(hint(15)), 401, "UNAUTHORIZED");
    expectApiError(await request(ctx.app).patch(`${BASE}/${id}`).send({ text: "x" }), 401, "UNAUTHORIZED");
    expectApiError(await request(ctx.app).delete(`${BASE}/${id}`), 401, "UNAUTHORIZED");
  });
});

describe("GET public", () => {
  it("publiés seulement, tri index ; status=all ignoré en anonyme ; admin status=all voit les inactifs", async () => {
    await setup();
    await create(hint(8, { value: 21, published: true }));
    await create(hint(2, { value: 1, published: true }));
    await create(hint(5, { published: false }));
    const anon = await request(ctx.app).get(`${BASE}?status=all`);
    expect(anon.status).toBe(200);
    expect((anon.body.items as any[]).map((h) => h.index)).toEqual([2, 8]);
    expect((await request(ctx.app).get(BASE)).body.items.map((h: any) => h.value)).toEqual([1, 21]);
    expect((await adminList()).map((h) => h.index)).toEqual([2, 5, 8]);
  });
});

describe("validations (400)", () => {
  const cases: Array<[string, Record<string, unknown>, string]> = [
    ["index 0", { index: 0 }, "index"],
    ["index 31", { index: 31 }, "index"],
    ["index décimal", { index: 2.5 }, "index"],
    ["index chaîne", { index: "3" }, "index"],
    ["value négative", { value: -1 }, "value"],
    ["value > 1e9", { value: 1_000_000_001 }, "value"],
    ["value décimale", { value: 1.5 }, "value"],
    ["value chaîne", { value: "8" }, "value"],
    ["text vide", { text: "" }, "text"],
    ["text > 200", { text: "t".repeat(201) }, "text"],
    ["location menubar (refusée v1.11)", { location: "menubar" }, "location"],
    ["location inconnue", { location: "cuisine" }, "location"],
    ["published non booléen", { published: 1 }, "published"],
  ];
  it.each(cases)("%s → path %s", async (_l, extra, p) => {
    await setup();
    const r = await create(hint(9, extra));
    expectApiError(r, 400, "VALIDATION_ERROR");
    expect(detailPaths(r)).toContain(p);
  });

  it("champs requis absents → 400 (index, text, location)", async () => {
    await setup();
    for (const k of ["index", "text", "location"]) {
      const body: Record<string, unknown> = hint(9);
      delete body[k];
      const r = await create(body);
      expectApiError(r, 400, "VALIDATION_ERROR");
      expect(detailPaths(r)).toContain(k);
    }
  });

  it("PATCH location menubar → 400", async () => {
    await setup();
    const id = (await create(hint(1))).body.id;
    expectApiError(await update(id, { location: "menubar" }), 400, "VALIDATION_ERROR");
  });

  it("les 19 emplacements sont acceptés ; texte brut conservé", async () => {
    await setup();
    for (const [i, location] of LOCATIONS.entries()) expect((await create(hint(i + 1, { location }))).status, location).toBe(201);
    const t = await create(hint(25, { text: "<img src=x onerror=alert(1)>" }));
    expect(t.body.text).toBe("<img src=x onerror=alert(1)>");
  });
});

describe("easter eggs v1.11 : déclencheurs geo et fibonacci, action hint", () => {
  const step = { action: { type: "print", lines: ["trouvé"] }, delayMs: 0 };
  const egg = (trigger: unknown, name = "Geo") => ({ name, trigger, steps: [step] });
  const createEgg = (b: unknown) => request(ctx.app).post(EGGS).set(auth).send(b as object);

  it("geo : 201 avec défaut app \"any\" ; admin voit les valeurs exactes", async () => {
    await setup();
    const r = await createEgg(egg({ type: "geo", lat: 48.85837, lng: 2.294481, radiusKm: 0.2, minZoom: 14 }));
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    expect(r.body.trigger).toEqual({ type: "geo", lat: 48.85837, lng: 2.294481, radiusKm: 0.2, minZoom: 14, app: "any" });
    const all = (await request(ctx.app).get(`${EGGS}?status=all`).set(auth)).body.items as any[];
    expect(all.find((e) => e.id === r.body.id).trigger).toMatchObject({ lat: 48.85837, lng: 2.294481, radiusKm: 0.2 });
  });

  it("R-37 : GET public → lat/lng arrondis à 2 décimales, radiusKm relevé à 1 au minimum ; jamais les valeurs exactes", async () => {
    await setup();
    const small = (await createEgg(egg({ type: "geo", lat: 48.85837, lng: 2.294481, radiusKm: 0.2, minZoom: 14, app: "earth" }, "Tour"))).body;
    const big = (await createEgg(egg({ type: "geo", lat: -33.856784, lng: 151.215297, radiusKm: 12.5, minZoom: 3, app: "maps" }, "Opéra"))).body;
    const res = await request(ctx.app).get(EGGS);
    expect(res.status).toBe(200);
    for (const exact of ["48.85837", "2.294481", "33.856784", "151.215297"]) expect(res.text).not.toContain(exact);
    const pub = res.body.items as any[];
    expect(pub.find((e) => e.id === small.id).trigger).toEqual({ type: "geo", lat: 48.86, lng: 2.29, radiusKm: 1, minZoom: 14, app: "earth" });
    expect(pub.find((e) => e.id === big.id).trigger).toEqual({ type: "geo", lat: -33.86, lng: 151.22, radiusKm: 12.5, minZoom: 3, app: "maps" });
  });

  it.each([
    ["lat > 90", { lat: 91 }, "trigger.lat"],
    ["lat < -90", { lat: -91 }, "trigger.lat"],
    ["lng > 180", { lng: 181 }, "trigger.lng"],
    ["lng < -180", { lng: -181 }, "trigger.lng"],
    ["radiusKm < 0.1", { radiusKm: 0.05 }, "trigger.radiusKm"],
    ["radiusKm > 5000", { radiusKm: 5001 }, "trigger.radiusKm"],
    ["minZoom < 0", { minZoom: -1 }, "trigger.minZoom"],
    ["minZoom > 22", { minZoom: 23 }, "trigger.minZoom"],
    ["app inconnue", { app: "safari" }, "trigger.app"],
    ["lat absente", { lat: undefined }, "trigger.lat"],
  ])("geo %s → 400 (%s)", async (_l, extra, p) => {
    await setup();
    const trigger: Record<string, unknown> = { type: "geo", lat: 10, lng: 10, radiusKm: 1, minZoom: 5, ...extra };
    for (const k of Object.keys(extra)) if ((extra as Record<string, unknown>)[k] === undefined) delete trigger[k];
    const r = await createEgg(egg(trigger));
    expectApiError(r, 400, "VALIDATION_ERROR");
    expect(detailPaths(r)).toContain(p);
  });

  it("geo : bornes acceptées (radiusKm 0.1 et 5000, minZoom 0 et 22, lat ±90, lng ±180)", async () => {
    await setup();
    const t = (o: Record<string, number>, i: number) => egg({ type: "geo", lat: 0, lng: 0, radiusKm: 1, minZoom: 1, ...o }, `B${i}`);
    const variants = [{ radiusKm: 0.1 }, { radiusKm: 5000 }, { minZoom: 0 }, { minZoom: 22 }, { lat: 90, lng: 180 }, { lat: -90, lng: -180 }];
    for (const [i, v] of variants.entries()) expect((await createEgg(t(v, i))).status, JSON.stringify(v)).toBe(201);
  });

  it("fibonacci : 201 { type } ; un 2e → 409 TRIGGER_TAKEN path trigger (POST et PATCH) ; PATCH sur lui-même autorisé ; supprimé → recréable", async () => {
    await setup();
    const first = await createEgg(egg({ type: "fibonacci" }, "Suite complète"));
    expect(first.status, JSON.stringify(first.body)).toBe(201);
    expect(first.body.trigger).toEqual({ type: "fibonacci" });
    const dup = await createEgg(egg({ type: "fibonacci" }, "Doublon"));
    expectApiError(dup, 409, "TRIGGER_TAKEN");
    expect(detailPaths(dup)).toEqual(["trigger"]);
    const other = (await createEgg(egg({ type: "word", word: "fibo" }, "Mot"))).body;
    const p = await request(ctx.app).patch(`${EGGS}/${other.id}`).set(auth).send({ trigger: { type: "fibonacci" } });
    expectApiError(p, 409, "TRIGGER_TAKEN");
    expect(detailPaths(p)).toEqual(["trigger"]);
    expect((await request(ctx.app).patch(`${EGGS}/${first.body.id}`).set(auth).send({ trigger: { type: "fibonacci" }, name: "Renommé" })).status).toBe(200);
    expect((await request(ctx.app).delete(`${EGGS}/${first.body.id}`).set(auth)).status).toBe(204);
    expect((await createEgg(egg({ type: "fibonacci" }, "Nouveau"))).status).toBe(201);
  });

  it("action hint { type, hintId } acceptée dans un egg et une commande Terminal ; hintId non entier → 400", async () => {
    await setup();
    const h = (await create(hint(3, { location: "terminal", published: true }))).body;
    const e = await createEgg({ name: "Révèle", trigger: { type: "word", word: "indice" }, steps: [{ action: { type: "hint", hintId: h.id }, delayMs: 0 }] });
    expect(e.status, JSON.stringify(e.body)).toBe(201);
    expect(e.body.steps[0].action).toEqual({ type: "hint", hintId: h.id });
    const c = await request(ctx.app).post("/api/terminal/commands").set(auth).send({ name: "secret-fibo", action: { type: "hint", hintId: h.id } });
    expect(c.status, JSON.stringify(c.body)).toBe(201);
    expectApiError(await createEgg({ name: "Mauvais", trigger: { type: "word", word: "mauvais" }, steps: [{ action: { type: "hint", hintId: "x" }, delayMs: 0 }] }), 400, "VALIDATION_ERROR");
  });

  it("geo : open-url https accepté (R-05 ne l'interdit que pour date et visits)", async () => {
    await setup();
    const r = await createEgg({ name: "Geo url", trigger: { type: "geo", lat: 1, lng: 1, radiusKm: 1, minZoom: 1 }, steps: [{ action: { type: "open-url", url: "https://exemple.org" }, delayMs: 0 }] });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
  });

  it("le seed v1.10 reste inchangé : aucun egg geo ou fibonacci par défaut", async () => {
    await setup();
    const pub = (await request(ctx.app).get(EGGS)).body.items as any[];
    expect(pub.some((e) => e.trigger.type === "geo" || e.trigger.type === "fibonacci")).toBe(false);
  });
});

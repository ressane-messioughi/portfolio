import request from "supertest";
import { afterEach, describe, expect, it } from "vitest";
import { ISO_RE, bearer, buildApp, detailPaths, expectApiError, login } from "./helpers.js";

/**
 * Q39 — API v1.11 §6 quattuordecies : Plans, repères `/api/places`.
 * Vie privée : réponse anonyme arrondie selon `precision` (exact 5, street 3, city 1, region 0) ; valeurs exactes jamais exposées ;
 * Révision utilisateur : `precision` = `exact` par défaut pour TOUTES les catégories (arrondi = option par repère).
 */

const BASE = "/api/places";
const KEYS = ["category", "color", "createdAt", "description", "icon", "id", "imageUrl", "lat", "lng", "order", "precision", "published", "title", "updatedAt", "url"];
// Coordonnées volontairement riches en décimales (domicile fictif).
const LAT = 45.764043712;
const LNG = 4.835658949;
const round = (x: number, n: number) => Math.round(x * 10 ** n) / 10 ** n;

let ctx: ReturnType<typeof buildApp>;
let auth: { Authorization: string };
afterEach(() => ctx?.cleanup());
async function setup(opts: Parameters<typeof buildApp>[0] = {}) {
  ctx = buildApp(opts);
  auth = bearer(await login(ctx.app));
  // Repartir d'une table vide (seed éventuel).
  for (const p of await adminList()) await request(ctx.app).delete(`${BASE}/${p.id}`).set(auth);
}
const place = (extra: Record<string, unknown> = {}) => ({ title: "Repère", category: "work", lat: LAT, lng: LNG, ...extra });
const create = (body: unknown) => request(ctx.app).post(BASE).set(auth).send(body as object);
const update = (id: number, body: unknown) => request(ctx.app).patch(`${BASE}/${id}`).set(auth).send(body as object);
const adminList = async () => (await request(ctx.app).get(`${BASE}?status=all`).set(auth)).body.items as Array<Record<string, any>>;
const publicList = async () => {
  const r = await request(ctx.app).get(BASE);
  expect(r.status).toBe(200);
  return r.body.items as Array<Record<string, any>>;
};
async function created(extra: Record<string, unknown> = {}) {
  const r = await create(place(extra));
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  return r.body as Record<string, any>;
}
/** Nombre de décimales significatives d'un nombre. */
const decimals = (x: number) => (String(x).split(".")[1] ?? "").length;

describe("CRUD admin", () => {
  it("POST 201 : forme exacte, défauts (color #FF9500, description \"\", url/imageUrl null, published false, precision exact, icône selon catégorie, order 0)", async () => {
    await setup();
    const r = await create({ title: "La Plateforme", category: "experience", lat: LAT, lng: LNG });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    expect(Object.keys(r.body).sort()).toEqual(KEYS);
    expect(r.body).toMatchObject({ title: "La Plateforme", category: "experience", color: "#FF9500", description: "", url: null, imageUrl: null, published: false, precision: "exact", order: 0, lat: LAT, lng: LNG });
    expect(r.body.icon).toMatch(/^[a-z0-9-]{1,40}$/);
    expect(r.body.createdAt).toMatch(ISO_RE);
    expect(r.body.updatedAt).toMatch(ISO_RE);
    const second = await created();
    expect(second.order, "order = max + 1").toBe(1);
  });

  it("icône par défaut différente selon la catégorie ; icône fournie conservée", async () => {
    await setup();
    const icons = new Set<string>();
    for (const category of ["home", "work", "experience", "education", "other"]) icons.add((await created({ category })).icon);
    expect(icons.size, "une icône par défaut par catégorie").toBeGreaterThan(1);
    expect((await created({ icon: "map-pin" })).icon).toBe("map-pin");
  });

  it("precision exact par défaut pour toutes les catégories, `home` compris ; toutes les précisions acceptées", async () => {
    await setup();
    expect((await created({ category: "home" })).precision).toBe("exact");
    expect((await created({ category: "home", precision: "city" })).precision).toBe("city");
    expect((await created({ category: "home", precision: "exact" })).precision).toBe("exact");
    expect((await created({ category: "home", precision: "street" })).precision).toBe("street");
    expect((await created({ category: "work" })).precision).toBe("exact");
    expect((await created({ category: "education", precision: "region" })).precision).toBe("region");
  });

  it("admin : valeurs saisies exactes (GET status=all, POST, PATCH)", async () => {
    await setup();
    const p = await created({ category: "home", precision: "city", published: true });
    expect(p).toMatchObject({ lat: LAT, lng: LNG });
    const row = (await adminList()).find((x) => x.id === p.id)!;
    expect(row).toMatchObject({ lat: LAT, lng: LNG, precision: "city" });
    const u = await update(p.id, { description: "Mis à jour" });
    expect(u.status).toBe(200);
    expect(u.body).toMatchObject({ lat: LAT, lng: LNG, description: "Mis à jour" });
  });

  it("PATCH partiel : champs omis conservés ; changement de catégorie ne réécrit pas une precision existante ; 404 ; DELETE 204 puis 404", async () => {
    await setup();
    const p = await created({ title: "Avant", color: "#123456", description: "desc" });
    const u = await update(p.id, { title: "Après" });
    expect(u.status, JSON.stringify(u.body)).toBe(200);
    expect(u.body).toMatchObject({ title: "Après", color: "#123456", description: "desc", category: "work", precision: "exact" });
    expect(Date.parse(u.body.updatedAt)).toBeGreaterThanOrEqual(Date.parse(p.updatedAt));
    expectApiError(await update(999999, { title: "x" }), 404, "NOT_FOUND");
    expect((await request(ctx.app).delete(`${BASE}/${p.id}`).set(auth)).status).toBe(204);
    expectApiError(await request(ctx.app).delete(`${BASE}/${p.id}`).set(auth), 404, "NOT_FOUND");
    expectApiError(await update(p.id, { title: "x" }), 404, "NOT_FOUND");
  });

  it("PUT /order : ids = tous les ids → order = index, tri order puis id ; incomplet, doublon, inconnu → 400", async () => {
    await setup();
    const a = (await created({ title: "A" })).id;
    const b = (await created({ title: "B" })).id;
    const c = (await created({ title: "C" })).id;
    const r = await request(ctx.app).put(`${BASE}/order`).set(auth).send({ ids: [c, a, b] });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect((r.body.items as any[]).map((x) => x.id)).toEqual([c, a, b]);
    expect((await adminList()).map((x) => [x.id, x.order])).toEqual([[c, 0], [a, 1], [b, 2]]);
    for (const ids of [[a, b], [a, b, b], [a, b, c, 999999], [], "x", [a, b, "c"]])
      expectApiError(await request(ctx.app).put(`${BASE}/order`).set(auth).send({ ids }), 400, "VALIDATION_ERROR");
  });

  it("anonyme : POST / PATCH / DELETE / PUT order → 401 ; jeton invalide → 401", async () => {
    await setup();
    const p = await created();
    expectApiError(await request(ctx.app).post(BASE).send(place()), 401, "UNAUTHORIZED");
    expectApiError(await request(ctx.app).patch(`${BASE}/${p.id}`).send({ title: "x" }), 401, "UNAUTHORIZED");
    expectApiError(await request(ctx.app).delete(`${BASE}/${p.id}`), 401, "UNAUTHORIZED");
    expectApiError(await request(ctx.app).put(`${BASE}/order`).send({ ids: [p.id] }), 401, "UNAUTHORIZED");
    expectApiError(await request(ctx.app).post(BASE).set("Authorization", "Bearer faux").send(place()), 401, "UNAUTHORIZED");
  });

  it("200 repères maximum : le 201e → 400 path \"\"", async () => {
    await setup();
    for (let i = 0; i < 200; i++) expect((await create(place({ title: `R${i}` }))).status, `repère ${i + 1}`).toBe(201);
    const r = await create(place({ title: "Un de trop" }));
    expectApiError(r, 400, "VALIDATION_ERROR");
    expect(detailPaths(r)).toEqual([""]);
    expect((await adminList()).length).toBe(200);
  });
});

describe("GET public : publiés seulement, ARRONDIS (vie privée)", () => {
  it.each([
    ["exact", 5],
    ["street", 3],
    ["city", 1],
    ["region", 0],
  ] as const)("precision %s → %i décimales sur lat et lng", async (precision, n) => {
    await setup();
    const p = await created({ precision, published: true });
    const pub = (await publicList()).find((x) => x.id === p.id)!;
    expect(pub.lat).toBe(round(LAT, n));
    expect(pub.lng).toBe(round(LNG, n));
    expect(decimals(pub.lat)).toBeLessThanOrEqual(n);
    expect(decimals(pub.lng)).toBeLessThanOrEqual(n);
  });

  it("aucune valeur exacte dans la réponse anonyme (ni lat/lng, ni champ annexe) ; brouillons absents ; tri order, id", async () => {
    await setup();
    const home = await created({ category: "home", precision: "city", published: true, title: "Maison" });
    await created({ published: false, title: "Brouillon" });
    const work = await created({ published: true, title: "Bureau", precision: "street" });
    const r = await request(ctx.app).get(BASE);
    expect(r.status).toBe(200);
    const raw = r.text;
    expect(raw, "lat exacte absente").not.toContain(String(LAT));
    expect(raw, "lng exacte absente").not.toContain(String(LNG));
    expect(raw).not.toContain(String(round(LAT, 5)).slice(0, 8)); // même pas 5 décimales pour city/street
    const items = r.body.items as any[];
    expect(items.map((x) => x.title)).toEqual(["Maison", "Bureau"]);
    expect(items.find((x) => x.id === home.id)).toMatchObject({ lat: round(LAT, 1), lng: round(LNG, 1) });
    expect(items.find((x) => x.id === work.id)).toMatchObject({ lat: round(LAT, 3), lng: round(LNG, 3) });
    for (const it of items) expect(Object.keys(it).sort(), "réponse anonyme : tous les champs (precision, createdAt, updatedAt compris)").toEqual(KEYS);
  });

  it("anonyme : status=all ignoré (forcé aux publiés, toujours arrondis) ; admin status=all : brouillons et exactes", async () => {
    await setup();
    await created({ category: "home", precision: "city", published: false, title: "Caché" });
    const pub = await created({ category: "home", precision: "city", published: true, title: "Visible" });
    const anon = await request(ctx.app).get(`${BASE}?status=all`);
    expect(anon.status).toBe(200);
    expect((anon.body.items as any[]).map((x) => x.title)).toEqual(["Visible"]);
    expect(anon.text).not.toContain(String(LAT));
    const all = await adminList();
    expect(all.map((x) => x.title).sort()).toEqual(["Caché", "Visible"]);
    expect(all.find((x) => x.id === pub.id)).toMatchObject({ lat: LAT, lng: LNG });
  });

  it("valeurs limites arrondies correctement (signes, ±180, ±90)", async () => {
    await setup();
    const a = await created({ lat: -33.868819, lng: -151.209295, precision: "city", published: true });
    const b = await created({ lat: 90, lng: 180, precision: "region", published: true });
    const c = await created({ lat: -90, lng: -180, precision: "exact", published: true });
    const items = await publicList();
    expect(items.find((x) => x.id === a.id)).toMatchObject({ lat: -33.9, lng: -151.2 });
    expect(items.find((x) => x.id === b.id)).toMatchObject({ lat: 90, lng: 180 });
    expect(items.find((x) => x.id === c.id)).toMatchObject({ lat: -90, lng: -180 });
  });

  it("PATCH precision exact → city : la réponse publique suit immédiatement", async () => {
    await setup();
    const p = await created({ published: true });
    expect((await publicList())[0].lat).toBe(round(LAT, 5));
    await update(p.id, { precision: "city" });
    expect((await publicList())[0].lat).toBe(round(LAT, 1));
  });
});

describe("validations (400)", () => {
  const cases: Array<[string, Record<string, unknown>, string]> = [
    ["title absent", { title: undefined }, "title"],
    ["title vide", { title: "" }, "title"],
    ["title > 80", { title: "t".repeat(81) }, "title"],
    ["category inconnue", { category: "maison" }, "category"],
    ["icon majuscules", { icon: "MapPin" }, "icon"],
    ["icon > 40", { icon: "a".repeat(41) }, "icon"],
    ["icon avec espace", { icon: "map pin" }, "icon"],
    ["color sans #", { color: "FF9500" }, "color"],
    ["color 3 chiffres", { color: "#F90" }, "color"],
    ["color non hexa", { color: "#GG9500" }, "color"],
    ["description > 2000", { description: "d".repeat(2001) }, "description"],
    ["url http", { url: "http://exemple.org" }, "url"],
    ["url javascript", { url: "javascript:alert(1)" }, "url"],
    ["url > 500", { url: `https://exemple.org/${"a".repeat(490)}` }, "url"],
    ["imageUrl http (règle U : https seulement)", { imageUrl: "http://exemple.org/x.png" }, "imageUrl"],
    ["imageUrl traversée", { imageUrl: "/uploads/../etc/passwd" }, "imageUrl"],
    ["published non booléen", { published: "oui" }, "published"],
    ["lat absente", { lat: undefined }, "lat"],
    ["lat > 90", { lat: 90.0001 }, "lat"],
    ["lat < -90", { lat: -90.0001 }, "lat"],
    ["lat chaîne", { lat: "45.7" }, "lat"],
    ["lat NaN (null)", { lat: null }, "lat"],
    ["lng > 180", { lng: 180.0001 }, "lng"],
    ["lng < -180", { lng: -180.0001 }, "lng"],
    ["lng absente", { lng: undefined }, "lng"],
    ["precision inconnue", { precision: "quartier" }, "precision"],
  ];
  it.each(cases)("%s → path %s", async (_label, extra, pathName) => {
    await setup();
    const body = place(extra);
    for (const k of Object.keys(extra)) if (extra[k] === undefined) delete (body as Record<string, unknown>)[k];
    const r = await create(body);
    expectApiError(r, 400, "VALIDATION_ERROR");
    expect(detailPaths(r)).toContain(pathName);
  });

  it("PATCH : mêmes validations ; `order`, `id`, `createdAt` non modifiables (ignorés ou 400, jamais appliqués)", async () => {
    await setup();
    const p = await created();
    expectApiError(await update(p.id, { lat: 91 }), 400, "VALIDATION_ERROR");
    expectApiError(await update(p.id, { color: "rouge" }), 400, "VALIDATION_ERROR");
    const r = await update(p.id, { order: 42, id: 777, createdAt: "2000-01-01T00:00:00.000Z" });
    expect([200, 400]).toContain(r.status);
    const row = (await adminList()).find((x) => x.id === p.id)!;
    expect(row.order).toBe(0);
    expect(row.createdAt).toBe(p.createdAt);
  });

  it("valeurs limites acceptées : title 80, description 2000, url https 500, imageUrl /uploads, lat ±90, lng ±180, couleur minuscule", async () => {
    await setup();
    const url = `https://exemple.org/${"a".repeat(500 - "https://exemple.org/".length)}`;
    const r = await create(place({ title: "t".repeat(80), description: "d".repeat(2000), url, imageUrl: "/uploads/plan.png", lat: -90, lng: 180, color: "#abcdef" }));
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    expect(r.body).toMatchObject({ url, imageUrl: "/uploads/plan.png", color: "#abcdef" });
  });

  it("texte brut : balises conservées telles quelles", async () => {
    await setup();
    const p = await created({ title: "<b>gras</b>", description: "<script>alert(1)</script>" });
    expect(p.title).toBe("<b>gras</b>");
    expect(p.description).toBe("<script>alert(1)</script>");
  });
});

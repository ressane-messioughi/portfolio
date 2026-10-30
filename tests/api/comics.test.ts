import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { bearer, buildApp, expectApiError, login } from "./helpers.js";

/**
 * Q46 (Livre) — API v1.12 §6 quindecies « Livre — bandes dessinées » (`/api/comics`) :
 * coordonnées 0..100 (x + w ≤ 100, y + h ≤ 100), bornes (12 bulles, 16 cases, 30 albums), texte brut,
 * liste anonyme publiée sans `pages` (+ `pageCount`), brouillon 404 anonyme, `pages` remplacé, ordre exact.
 */

const BASE = "/api/comics";
let ctx: ReturnType<typeof buildApp>;
let auth: { Authorization: string };
beforeEach(async () => {
  ctx = buildApp();
  auth = bearer(await login(ctx.app));
});
afterEach(() => ctx?.cleanup());

type Obj = Record<string, unknown>;
const bubble = (extra: Obj = {}): Obj => ({ id: "b1", kind: "speech", x: 10, y: 10, w: 30, h: 20, text: "Salut <b>toi</b> !", tail: "bottom-left", fontSize: "md", ...extra });
const panel = (extra: Obj = {}): Obj => ({ id: "c1", x: 0, y: 0, w: 50, h: 50, imageUrl: "/uploads/case.png", fit: "cover", focalX: 50, focalY: 50, background: "white", bubbles: [bubble()], ...extra });
const cpage = (extra: Obj = {}): Obj => ({ id: "p1", aspect: "portrait", template: "2x2", panels: [panel()], ...extra });
let n = 0;
const create = (extra: Obj = {}) =>
  request(ctx.app).post(BASE).set(auth).send({ slug: `album-${++n}`, title: "Mon album", readingDirection: "ltr", pages: [cpage()], ...extra });

describe("POST /api/comics — Admin", () => {
  it("201 : relu à l'identique ; texte des bulles stocké brut ; anonyme → 401", async () => {
    expect((await request(ctx.app).post(BASE).send({ slug: "x", title: "X", pages: [] })).status).toBe(401);
    const r = await create({ slug: "premier", status: "published", coverUrl: "/uploads/couv.png", description: "Une BD" });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    expect(r.body.pages).toEqual([cpage()]);
    expect(r.body.pages[0].panels[0].bubbles[0].text).toBe("Salut <b>toi</b> !");
    expect(r.body).toMatchObject({ slug: "premier", status: "published", readingDirection: "ltr" });
  });

  it("bords exacts acceptés (x + w = 100, y + h = 100, 0)", async () => {
    const r = await create({ pages: [cpage({ panels: [panel({ x: 50, w: 50, y: 0, h: 100, bubbles: [bubble({ x: 0, y: 80, w: 100, h: 20 })] })] })] });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
  });

  const bad: Array<[string, Obj]> = [
    ["case x + w > 100", { pages: [cpage({ panels: [panel({ x: 60, w: 50 })] })] }],
    ["case y + h > 100", { pages: [cpage({ panels: [panel({ y: 51, h: 50 })] })] }],
    ["case x négatif", { pages: [cpage({ panels: [panel({ x: -1 })] })] }],
    ["case w > 100", { pages: [cpage({ panels: [panel({ x: 0, w: 101 })] })] }],
    ["case x en chaîne", { pages: [cpage({ panels: [panel({ x: "10" })] })] }],
    ["bulle x + w > 100", { pages: [cpage({ panels: [panel({ bubbles: [bubble({ x: 80, w: 30 })] })] })] }],
    ["bulle y + h > 100", { pages: [cpage({ panels: [panel({ bubbles: [bubble({ y: 90, h: 20 })] })] })] }],
    ["focalX > 100", { pages: [cpage({ panels: [panel({ focalX: 101 })] })] }],
    ["bulle texte vide", { pages: [cpage({ panels: [panel({ bubbles: [bubble({ text: "" })] })] })] }],
    ["bulle texte > 500", { pages: [cpage({ panels: [panel({ bubbles: [bubble({ text: "a".repeat(501) })] })] })] }],
    ["bulle kind inconnu", { pages: [cpage({ panels: [panel({ bubbles: [bubble({ kind: "whisper" })] })] })] }],
    ["bulle tail inconnue", { pages: [cpage({ panels: [panel({ bubbles: [bubble({ tail: "up" })] })] })] }],
    ["13 bulles", { pages: [cpage({ panels: [panel({ bubbles: Array.from({ length: 13 }, (_, i) => bubble({ id: `b${i}` })) })] })] }],
    ["17 cases", { pages: [cpage({ panels: Array.from({ length: 17 }, (_, i) => panel({ id: `c${i}`, w: 5, h: 5 })) })] }],
    ["ids de case dupliqués", { pages: [cpage({ panels: [panel({ id: "c", w: 10 }), panel({ id: "c", w: 10 })] })] }],
    ["ids de page dupliqués", { pages: [cpage({ id: "p" }), cpage({ id: "p" })] }],
    ["id invalide", { pages: [cpage({ id: "Page 1" })] }],
    ["imageUrl externe", { pages: [cpage({ panels: [panel({ imageUrl: "https://exemple.org/a.png" })] })] }],
    ["coverUrl javascript:", { coverUrl: "javascript:alert(1)" }],
    ["aspect inconnu", { pages: [cpage({ aspect: "panorama" })] }],
    ["template > 40", { pages: [cpage({ template: "t".repeat(41) })] }],
    ["readingDirection inconnue", { readingDirection: "ttb" }],
    ["clé inconnue", { html: "<b>x</b>" }],
    ["pages absent", { pages: undefined }],
  ];
  it.each(bad)("%s → 400", async (_l, extra) => {
    expectApiError(await create(extra), 400, "VALIDATION_ERROR");
  });

  it("≤ 30 albums : le 31ᵉ → 400 ; ≤ 300 pages par album : 301 → 400", async () => {
    const pages301 = Array.from({ length: 301 }, (_, i) => ({ id: `p${i}`, aspect: "square", template: null, panels: [] }));
    expectApiError(await create({ pages: pages301 }), 400, "VALIDATION_ERROR");
    for (let i = 0; i < 30; i++) expect((await create({ pages: [] })).status).toBe(201);
    expectApiError(await create(), 400, "VALIDATION_ERROR");
  });
});

describe("GET /api/comics — Optionnel", () => {
  it("anonyme : publiés seulement, sans `pages`, avec pageCount, triés par order ; admin : tous, toujours sans `pages`", async () => {
    const d = (await create({ slug: "brouillon" })).body;
    const a = (await create({ slug: "a", status: "published", pages: [cpage(), cpage({ id: "p2" })] })).body;
    const b = (await create({ slug: "b", status: "published" })).body;
    expect((await request(ctx.app).put(`${BASE}/order`).set(auth).send({ ids: [b.id, a.id, d.id] })).status).toBe(200);
    const anon = await request(ctx.app).get(BASE);
    expect(anon.status).toBe(200);
    const items = anon.body.items as Obj[];
    expect(items.map((x) => x.slug)).toEqual(["b", "a"]);
    for (const it of items) expect(it).not.toHaveProperty("pages");
    expect(items.find((x) => x.slug === "a")!.pageCount).toBe(2);
    const adminItems = (await request(ctx.app).get(BASE).set(auth)).body.items as Obj[];
    expect(adminItems.map((x) => x.slug)).toContain("brouillon");
    for (const it of adminItems) {
      expect(it, "admin : liste toujours sans pages").not.toHaveProperty("pages");
      expect(typeof it.pageCount).toBe("number");
    }
  });

  it("GET /:slug : brouillon → 404 anonyme, 200 admin ; publié → 200 avec pages", async () => {
    await create({ slug: "brouillon" });
    await create({ slug: "pub", status: "published" });
    expectApiError(await request(ctx.app).get(`${BASE}/brouillon`), 404, "NOT_FOUND");
    expect((await request(ctx.app).get(`${BASE}/brouillon`).set(auth)).status).toBe(200);
    const pub = await request(ctx.app).get(`${BASE}/pub`);
    expect(pub.status).toBe(200);
    expect(pub.body.pages).toEqual([cpage()]);
  });
});

describe("PATCH / PUT order / DELETE — Admin", () => {
  it("PATCH : `pages` remplacé entièrement ; bornes revalidées", async () => {
    const c = (await create({ pages: [cpage(), cpage({ id: "p2" })] })).body;
    const r = await request(ctx.app).patch(`${BASE}/${c.id}`).set(auth).send({ pages: [cpage({ id: "seule" })] });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.pages.map((x: Obj) => x.id)).toEqual(["seule"]);
    expectApiError(await request(ctx.app).patch(`${BASE}/${c.id}`).set(auth).send({ pages: [cpage({ panels: [panel({ x: 90, w: 20 })] })] }), 400, "VALIDATION_ERROR");
  });

  it("PUT /order : ids exacts requis (manquant, en trop ou dupliqué → 400)", async () => {
    const a = (await create()).body.id as number;
    const b = (await create()).body.id as number;
    expect((await request(ctx.app).put(`${BASE}/order`).set(auth).send({ ids: [b, a] })).status).toBe(200);
    for (const ids of [[a], [a, b, 9999], [a, a]]) expectApiError(await request(ctx.app).put(`${BASE}/order`).set(auth).send({ ids }), 400, "VALIDATION_ERROR");
  });

  it("DELETE : 401 anonyme, 204, puis 404", async () => {
    const c = (await create({ slug: "x" })).body;
    expect((await request(ctx.app).delete(`${BASE}/${c.id}`)).status).toBe(401);
    expect((await request(ctx.app).delete(`${BASE}/${c.id}`).set(auth)).status).toBe(204);
    expectApiError(await request(ctx.app).get(`${BASE}/x`).set(auth), 404, "NOT_FOUND");
  });
});

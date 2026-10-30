import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ISO_RE, bearer, buildApp, expectApiError, login } from "./helpers.js";

/**
 * Q46 (pages) — API v1.12 §6 quindecies « Pages libres » : CRUD admin, brouillon 404 anonyme, liste anonyme sans `blocks`,
 * `SLUG_TAKEN`, `publishedAt`, bornes (titre, description, ≤ 50 pages), MediaUrl (`coverImage`, `icon`).
 */

const BASE = "/api/pages";
let ctx: ReturnType<typeof buildApp>;
let auth: { Authorization: string };
beforeEach(async () => {
  ctx = buildApp();
  auth = bearer(await login(ctx.app));
});
afterEach(() => ctx?.cleanup());

const BLOCKS = [{ id: "a", type: "paragraph", content: [{ text: "Bonjour" }] }];
const create = (body: Record<string, unknown>) => request(ctx.app).post(BASE).set(auth).send({ title: "À propos", blocks: BLOCKS, ...body });
const PAGE_KEYS = ["blocks", "coverImage", "createdAt", "description", "icon", "id", "imageVariants", "publishedAt", "showInDock", "slug", "status", "title", "updatedAt"];

describe("POST /api/pages — Admin", () => {
  it("201 : forme complète, défauts (draft, showInDock false), publishedAt null en brouillon", async () => {
    expect((await request(ctx.app).post(BASE).send({ slug: "x", title: "X", blocks: BLOCKS })).status).toBe(401);
    const r = await create({ slug: "a-propos" });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    expect(Object.keys(r.body).sort()).toEqual(PAGE_KEYS);
    expect(r.body).toMatchObject({ slug: "a-propos", title: "À propos", status: "draft", showInDock: false, publishedAt: null, description: null, coverImage: null, icon: null, blocks: BLOCKS });
    expect(r.body.createdAt).toMatch(ISO_RE);
  });

  it("publié : publishedAt fixé ; slug déjà pris → 409 SLUG_TAKEN ; slug invalide → 400", async () => {
    const r = await create({ slug: "cv-detaille", status: "published", showInDock: true, icon: "/uploads/icone.png", coverImage: "/assets/couv.jpg" });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    expect(r.body.publishedAt).toMatch(ISO_RE);
    expectApiError(await create({ slug: "cv-detaille" }), 409, "SLUG_TAKEN");
    expectApiError(await create({ slug: "Pas Un Slug" }), 400, "VALIDATION_ERROR");
  });

  it.each([
    ["titre vide", { title: "" }],
    ["titre > 200", { title: "t".repeat(201) }],
    ["description > 300", { description: "d".repeat(301) }],
    ["coverImage externe", { coverImage: "https://exemple.org/a.png" }],
    ["icon javascript:", { icon: "javascript:alert(1)" }],
    ["status inconnu", { status: "archived" }],
    ["clé inconnue", { html: "<b>x</b>" }],
    ["blocks absent", { blocks: undefined }],
  ])("%s → 400", async (_l, extra) => {
    expectApiError(await create({ slug: "p", ...extra }), 400, "VALIDATION_ERROR");
  });

  it("≤ 50 pages : la 51ᵉ → 400", async () => {
    for (let i = 0; i < 50; i++) expect((await create({ slug: `p${i}` })).status).toBe(201);
    expectApiError(await create({ slug: "p50" }), 400, "VALIDATION_ERROR");
  });
});

describe("GET /api/pages — Optionnel", () => {
  it("anonyme : seulement les publiées, sans `blocks` ; admin : toutes, avec `blocks`", async () => {
    await create({ slug: "brouillon" });
    await create({ slug: "publiee", status: "published" });
    const anon = await request(ctx.app).get(BASE);
    expect(anon.status).toBe(200);
    const items = (anon.body.items ?? anon.body) as Array<Record<string, unknown>>;
    expect(items.map((x) => x.slug)).toEqual(["publiee"]);
    expect(items[0]).not.toHaveProperty("blocks");
    const admin = await request(ctx.app).get(BASE).set(auth);
    const all = (admin.body.items ?? admin.body) as Array<Record<string, unknown>>;
    expect(all.map((x) => x.slug).sort()).toEqual(["brouillon", "publiee"]);
    for (const x of all) expect(x.blocks, "admin : blocks présents").toEqual(BLOCKS);
  });

  it("GET /:slug : brouillon → 404 anonyme, 200 admin ; publiée → 200 avec blocks ; inconnue → 404", async () => {
    await create({ slug: "brouillon" });
    await create({ slug: "publiee", status: "published" });
    expectApiError(await request(ctx.app).get(`${BASE}/brouillon`), 404, "NOT_FOUND");
    expect((await request(ctx.app).get(`${BASE}/brouillon`).set(auth)).status).toBe(200);
    const pub = await request(ctx.app).get(`${BASE}/publiee`);
    expect(pub.status).toBe(200);
    expect(pub.body.blocks).toEqual(BLOCKS);
    expectApiError(await request(ctx.app).get(`${BASE}/inconnue`), 404, "NOT_FOUND");
  });
});

describe("PATCH / DELETE /api/pages/:id — Admin", () => {
  it("PATCH : publication, blocks remplacés, slug pris → 409 ; DELETE 204 puis 404", async () => {
    const a = (await create({ slug: "a" })).body;
    await create({ slug: "b" });
    expect((await request(ctx.app).patch(`${BASE}/${a.id}`).send({ status: "published" })).status).toBe(401);
    const blocks = [{ id: "z", type: "divider", style: "line" }];
    const r = await request(ctx.app).patch(`${BASE}/${a.id}`).set(auth).send({ status: "published", blocks });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.publishedAt).toMatch(ISO_RE);
    expect(r.body.blocks).toEqual(blocks);
    expectApiError(await request(ctx.app).patch(`${BASE}/${a.id}`).set(auth).send({ slug: "b" }), 409, "SLUG_TAKEN");
    expect((await request(ctx.app).delete(`${BASE}/${a.id}`)).status).toBe(401);
    expect((await request(ctx.app).delete(`${BASE}/${a.id}`).set(auth)).status).toBe(204);
    expectApiError(await request(ctx.app).get(`${BASE}/a`).set(auth), 404, "NOT_FOUND");
    expectApiError(await request(ctx.app).patch(`${BASE}/${a.id}`).set(auth).send({ title: "x" }), 404, "NOT_FOUND");
  });
});

import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ISO_RE, bearer, buildApp, detailPaths, expectApiError, login } from "./helpers.js";

/** API v1.7 §6 sexies — Vidéos (QuickTime Player) : CRUD admin, ordre, publication (Q18). */

const BASE = "/api/videos";
let ctx: ReturnType<typeof buildApp>;
let auth: { Authorization: string };
afterEach(() => ctx?.cleanup());
beforeEach(async () => {
  ctx = buildApp();
  auth = bearer(await login(ctx.app));
});

const list = (q = "", withAuth = true) => {
  const r = request(ctx.app).get(`${BASE}${q}`);
  return withAuth ? r.set(auth) : r;
};
const create = (body: unknown, withAuth = true) => {
  const r = request(ctx.app).post(BASE);
  return (withAuth ? r.set(auth) : r).send(body as object);
};
const update = (id: number | string, body: unknown) => request(ctx.app).patch(`${BASE}/${id}`).set(auth).send(body as object);
const remove = (id: number) => request(ctx.app).delete(`${BASE}/${id}`).set(auth);
const putOrder = (ids: unknown, withAuth = true) => {
  const r = request(ctx.app).put(`${BASE}/order`);
  return (withAuth ? r.set(auth) : r).send({ ids });
};
const vid = (title: string, extra: Record<string, unknown> = {}) => ({ title, url: `/uploads/${title.toLowerCase().replace(/\W+/g, "-")}.mp4`, ...extra });
const ids = async (q = "?status=all") => ((await list(q)).body.items as Array<{ id: number }>).map((v) => v.id);

describe("POST /api/videos", () => {
  it("201 : forme complète, défauts (posterUrl null, published true), order = max + 1", async () => {
    const a = await create(vid("Démo 1"));
    expect(a.status, JSON.stringify(a.body)).toBe(201);
    expect(a.body).toMatchObject({ title: "Démo 1", posterUrl: null, published: true, order: 0 });
    expect(typeof a.body.id).toBe("number");
    expect(a.body.createdAt).toMatch(ISO_RE);
    expect(a.body.updatedAt).toMatch(ISO_RE);
    const b = await create(vid("Démo 2", { posterUrl: "https://cdn.example.com/p.jpg", url: "https://cdn.example.com/v.webm" }));
    expect(b.body.order).toBe(1);
    expect(b.body.posterUrl).toBe("https://cdn.example.com/p.jpg");
  });

  it("titre trimé ; 120 caractères acceptés", async () => {
    expect((await create(vid("  Espaces  "))).body.title).toBe("Espaces");
    expect((await create(vid("t".repeat(120)))).status).toBe(201);
  });

  it.each([
    ["titre absent", { url: "/uploads/v.mp4" }, "title"],
    ["titre vide", { title: "   ", url: "/uploads/v.mp4" }, "title"],
    ["titre > 120", { title: "t".repeat(121), url: "/uploads/v.mp4" }, "title"],
    ["url absente", { title: "x" }, "url"],
    ["url http", { title: "x", url: "http://cdn.example.com/v.mp4" }, "url"],
    ["url relative", { title: "x", url: "v.mp4" }, "url"],
    ["url javascript:", { title: "x", url: "javascript:alert(1)" }, "url"],
    ["url > 500", { title: "x", url: `https://e.com/${"a".repeat(500)}.mp4` }, "url"],
    ["posterUrl invalide", { title: "x", url: "/uploads/v.mp4", posterUrl: "ftp://x/p.jpg" }, "posterUrl"],
    ["published non booléen", { title: "x", url: "/uploads/v.mp4", published: "oui" }, "published"],
  ])("%s → 400", async (_l, body, path) => {
    const res = await create(body);
    expectApiError(res, 400, "VALIDATION_ERROR");
    expect(detailPaths(res)).toContain(path);
  });

  it("401 sans jeton, rien n'est créé", async () => {
    expectApiError(await create(vid("Pirate"), false), 401, "UNAUTHORIZED");
    expect(await ids()).toEqual([]);
  });

  it("max 100 vidéos : la 101e → 400", async () => {
    for (let i = 0; i < 100; i++) expect((await create(vid(`V${i}`))).status, `n°${i + 1}`).toBe(201);
    expectApiError(await create(vid("V100")), 400, "VALIDATION_ERROR");
    expect(await ids()).toHaveLength(100);
  });
});

describe("GET /api/videos — publication et accès", () => {
  it("anonyme : publiées seulement, même avec status=all ; admin : status=all inclut les brouillons ; tri order, id", async () => {
    const a = (await create(vid("Publiée A"))).body;
    const hidden = (await create(vid("Cachée", { published: false }))).body;
    const b = (await create(vid("Publiée B"))).body;

    const anon = await list("?status=all", false);
    expect(anon.status).toBe(200);
    expect(anon.body.items.map((v: { id: number }) => v.id)).toEqual([a.id, b.id]);
    expect((await list("", false)).body.items.map((v: { id: number }) => v.id)).toEqual([a.id, b.id]);

    expect((await list("")).body.items.map((v: { id: number }) => v.id)).toEqual([a.id, b.id]);
    expect(await ids()).toEqual([a.id, hidden.id, b.id]);
  });

  it("status invalide → 400 ; jeton invalide = anonyme (jamais de brouillon)", async () => {
    await create(vid("Brouillon", { published: false }));
    expectApiError(await list("?status=tout"), 400, "VALIDATION_ERROR");
    const res = await request(ctx.app).get(`${BASE}?status=all`).set("Authorization", "Bearer faux.jeton.x");
    expect(res.status).toBe(200);
    expect(res.body.items).toEqual([]);
  });
});

describe("PATCH /api/videos/:id", () => {
  it("partiel ; posterUrl null efface ; published false masque pour l'anonyme ; updatedAt", async () => {
    const v = (await create(vid("Titre", { posterUrl: "/uploads/p.jpg" }))).body;
    const res = await update(v.id, { title: "Nouveau titre", posterUrl: null });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body).toMatchObject({ id: v.id, title: "Nouveau titre", posterUrl: null, url: v.url, published: true, order: v.order });
    await update(v.id, { published: false });
    expect((await list("", false)).body.items).toEqual([]);
  });

  it("{} → 400 « Données invalides. » ; 404 inconnu ; 400 id non numérique ; 401 sans jeton", async () => {
    const v = (await create(vid("X"))).body;
    const empty = await update(v.id, {});
    expectApiError(empty, 400, "VALIDATION_ERROR");
    expect(empty.body.error.message).toBe("Données invalides.");
    expectApiError(await update(999999, { title: "y" }), 404, "NOT_FOUND");
    expectApiError(await update("abc", { title: "y" }), 400, "VALIDATION_ERROR");
    expectApiError(await request(ctx.app).patch(`${BASE}/${v.id}`).send({ title: "y" }), 401, "UNAUTHORIZED");
  });

  it("url invalide en PATCH → 400, valeur inchangée", async () => {
    const v = (await create(vid("X"))).body;
    expectApiError(await update(v.id, { url: "http://x/v.mp4" }), 400, "VALIDATION_ERROR");
    expect((await list("?status=all")).body.items[0].url).toBe(v.url);
  });
});

describe("PUT /api/videos/order", () => {
  it("réordonne toutes les vidéos (brouillons compris) ; ids[i] → order i", async () => {
    for (const t of ["A", "B", "C"]) await create(vid(t, { published: t !== "B" }));
    const reversed = [...(await ids())].reverse();
    const res = await putOrder(reversed);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.items.map((v: { id: number }) => v.id)).toEqual(reversed);
    expect(res.body.items.map((v: { order: number }) => v.order)).toEqual([0, 1, 2]);
    expect(await ids()).toEqual(reversed);
  });

  it.each([
    ["id manquant", (l: number[]) => l.slice(1)],
    ["doublon", (l: number[]) => [...l.slice(1), l[1]]],
    ["id inconnu", (l: number[]) => [...l, 999999]],
    ["non numérique", (l: number[]) => [...l.slice(1), "x"]],
  ])("%s → 400, ordre inchangé", async (_l, mutate) => {
    for (const t of ["A", "B", "C"]) await create(vid(t));
    const before = await ids();
    expectApiError(await putOrder(mutate(before)), 400, "VALIDATION_ERROR");
    expect(await ids()).toEqual(before);
  });

  it("401 sans jeton", async () => {
    await create(vid("A"));
    expectApiError(await putOrder(await ids(), false), 401, "UNAUTHORIZED");
  });
});

describe("DELETE /api/videos/:id", () => {
  it("204 (corps vide) puis 404 ; 401 sans jeton ; les fichiers ne sont pas supprimés", async () => {
    const up = await request(ctx.app)
      .post("/api/uploads")
      .set(auth)
      .attach("file", Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from("ftypisom"), Buffer.alloc(200)]), {
        filename: "v.mp4",
        contentType: "video/mp4",
      });
    expect(up.status, JSON.stringify(up.body)).toBe(201);
    const v = (await create({ title: "Avec fichier", url: up.body.url })).body;
    expectApiError(await request(ctx.app).delete(`${BASE}/${v.id}`), 401, "UNAUTHORIZED");
    const del = await remove(v.id);
    expect(del.status).toBe(204);
    expect(del.text).toBe("");
    expectApiError(await remove(v.id), 404, "NOT_FOUND");
    expect((await request(ctx.app).get(up.body.url)).status).toBe(200);
  });
});

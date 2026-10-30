import { readdirSync } from "node:fs";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ISO_RE, bearer, buildApp, detailPaths, expectApiError, login } from "./helpers.js";

/** API v1.7.1 §6 septies — Musique : /api/tracks (CRUD, visibilité, ordre, validations) (Q21). */

const BASE = "/api/tracks";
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
const trk = (title: string, extra: Record<string, unknown> = {}) => ({ title, artist: "Ressane", url: `/uploads/${title.toLowerCase().replace(/\W+/g, "-")}.mp3`, ...extra });
const ids = async (q = "?status=all") => ((await list(q)).body.items as Array<{ id: number }>).map((v) => v.id);

describe("POST /api/tracks", () => {
  it("201 : forme exacte, défauts (album/coverUrl/durationSec null, published true), order = max + 1", async () => {
    const a = await create(trk("Piste 1"));
    expect(a.status, JSON.stringify(a.body)).toBe(201);
    expect(Object.keys(a.body).sort()).toEqual(
      ["album", "artist", "coverUrl", "createdAt", "durationSec", "id", "imageVariants", "order", "published", "title", "updatedAt", "url"].sort(),
    );
    expect(a.body).toMatchObject({ title: "Piste 1", artist: "Ressane", album: null, coverUrl: null, durationSec: null, published: true, order: 0 });
    expect(a.body.createdAt).toMatch(ISO_RE);
    const b = await create(trk("Piste 2", { album: "Album", coverUrl: "https://cdn.example.com/c.jpg", durationSec: 215, url: "https://cdn.example.com/p.ogg" }));
    expect(b.status, JSON.stringify(b.body)).toBe(201);
    expect(b.body).toMatchObject({ order: 1, album: "Album", coverUrl: "https://cdn.example.com/c.jpg", durationSec: 215 });
  });

  it("album \"\" → null ; titre/artiste trimés ; bornes 120 et durationSec 1 / 86400 acceptées", async () => {
    const r = await create(trk("  Titre  ", { artist: "  Moi  ", album: "" }));
    expect(r.body).toMatchObject({ title: "Titre", artist: "Moi", album: null });
    expect((await create(trk("t".repeat(120), { artist: "a".repeat(120), album: "b".repeat(120), durationSec: 1 }))).status).toBe(201);
    expect((await create(trk("long", { durationSec: 86400 }))).status).toBe(201);
  });

  it.each([
    ["titre absent", { artist: "a", url: "/uploads/a.mp3" }, "title"],
    ["titre vide", { title: "  ", artist: "a", url: "/uploads/a.mp3" }, "title"],
    ["titre > 120", { title: "t".repeat(121), artist: "a", url: "/uploads/a.mp3" }, "title"],
    ["artiste absent", { title: "t", url: "/uploads/a.mp3" }, "artist"],
    ["artiste vide", { title: "t", artist: "", url: "/uploads/a.mp3" }, "artist"],
    ["artiste > 120", { title: "t", artist: "a".repeat(121), url: "/uploads/a.mp3" }, "artist"],
    ["album > 120", { title: "t", artist: "a", album: "b".repeat(121), url: "/uploads/a.mp3" }, "album"],
    ["url absente", { title: "t", artist: "a" }, "url"],
    ["url http", { title: "t", artist: "a", url: "http://x.fr/a.mp3" }, "url"],
    ["url relative", { title: "t", artist: "a", url: "a.mp3" }, "url"],
    ["url javascript:", { title: "t", artist: "a", url: "javascript:alert(1)" }, "url"],
    ["coverUrl invalide", { title: "t", artist: "a", url: "/uploads/a.mp3", coverUrl: "data:image/png;base64,AA" }, "coverUrl"],
    ["durationSec 0", { title: "t", artist: "a", url: "/uploads/a.mp3", durationSec: 0 }, "durationSec"],
    ["durationSec > 86400", { title: "t", artist: "a", url: "/uploads/a.mp3", durationSec: 86401 }, "durationSec"],
    ["durationSec décimal", { title: "t", artist: "a", url: "/uploads/a.mp3", durationSec: 12.5 }, "durationSec"],
    ["published non booléen", { title: "t", artist: "a", url: "/uploads/a.mp3", published: "oui" }, "published"],
  ])("%s → 400", async (_l, body, path) => {
    const res = await create(body);
    expectApiError(res, 400, "VALIDATION_ERROR");
    expect(detailPaths(res)).toContain(path);
  });

  it("401 sans jeton, rien n'est créé", async () => {
    expectApiError(await create(trk("Pirate"), false), 401, "UNAUTHORIZED");
    expect(await ids()).toEqual([]);
  });

  it("max 500 pistes : la 501e → 400", async () => {
    for (let i = 0; i < 500; i++) expect((await create(trk(`P${i}`))).status, `n°${i + 1}`).toBe(201);
    expectApiError(await create(trk("P500")), 400, "VALIDATION_ERROR");
    expect(await ids()).toHaveLength(500);
  }, 60_000);
});

describe("GET /api/tracks — visibilité", () => {
  it("anonyme : publiées seulement (même status=all) ; admin status=all : tout ; tri order, id", async () => {
    const a = (await create(trk("A"))).body;
    const hidden = (await create(trk("Cachée", { published: false }))).body;
    const b = (await create(trk("B"))).body;
    expect((await list("?status=all", false)).body.items.map((v: { id: number }) => v.id)).toEqual([a.id, b.id]);
    expect((await list("", false)).body.items.map((v: { id: number }) => v.id)).toEqual([a.id, b.id]);
    expect((await list("")).body.items.map((v: { id: number }) => v.id)).toEqual([a.id, b.id]);
    expect(await ids()).toEqual([a.id, hidden.id, b.id]);
  });

  it("status invalide → 400 ; jeton invalide = anonyme", async () => {
    await create(trk("Brouillon", { published: false }));
    expectApiError(await list("?status=tout"), 400, "VALIDATION_ERROR");
    const res = await request(ctx.app).get(`${BASE}?status=all`).set("Authorization", "Bearer faux.jeton.x");
    expect(res.status).toBe(200);
    expect(res.body.items).toEqual([]);
  });
});

describe("PATCH /api/tracks/:id", () => {
  it("partiel ; null efface album/coverUrl/durationSec ; published false masque pour l'anonyme", async () => {
    const t = (await create(trk("X", { album: "Al", coverUrl: "/uploads/c.png", durationSec: 60 }))).body;
    const res = await update(t.id, { title: "Y", album: null, coverUrl: null, durationSec: null });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body).toMatchObject({ id: t.id, title: "Y", artist: "Ressane", album: null, coverUrl: null, durationSec: null, url: t.url });
    await update(t.id, { published: false });
    expect((await list("", false)).body.items).toEqual([]);
  });

  it("{} → 400 « Données invalides. » ; 404 ; id non numérique 400 ; 401 ; url invalide 400 (inchangée)", async () => {
    const t = (await create(trk("X"))).body;
    const empty = await update(t.id, {});
    expectApiError(empty, 400, "VALIDATION_ERROR");
    expect(empty.body.error.message).toBe("Données invalides.");
    expectApiError(await update(999999, { title: "y" }), 404, "NOT_FOUND");
    expectApiError(await update("abc", { title: "y" }), 400, "VALIDATION_ERROR");
    expectApiError(await request(ctx.app).patch(`${BASE}/${t.id}`).send({ title: "y" }), 401, "UNAUTHORIZED");
    expectApiError(await update(t.id, { url: "http://x/a.mp3" }), 400, "VALIDATION_ERROR");
    expectApiError(await update(t.id, { artist: null }), 400, "VALIDATION_ERROR");
    expect((await list("?status=all")).body.items[0]).toMatchObject({ url: t.url, artist: "Ressane" });
  });
});

describe("PUT /api/tracks/order", () => {
  it("réordonne toutes les pistes (brouillons compris)", async () => {
    for (const t of ["A", "B", "C"]) await create(trk(t, { published: t !== "B" }));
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
    for (const t of ["A", "B", "C"]) await create(trk(t));
    const before = await ids();
    expectApiError(await putOrder(mutate(before)), 400, "VALIDATION_ERROR");
    expect(await ids()).toEqual(before);
  });

  it("401 sans jeton ; /order non capturé par /:id", async () => {
    await create(trk("A"));
    expectApiError(await putOrder(await ids(), false), 401, "UNAUTHORIZED");
    const res = await request(ctx.app).patch(`${BASE}/order`).set(auth).send({ title: "x" });
    expect([400, 404]).toContain(res.status);
  });
});

describe("DELETE /api/tracks/:id", () => {
  it("204 puis 404 ; 401 sans jeton ; le fichier audio est conservé", async () => {
    const up = await request(ctx.app).post("/api/uploads").set(auth)
      .attach("file", Buffer.concat([Buffer.from("ID3"), Buffer.from([3, 0, 0, 0, 0, 0, 0]), Buffer.alloc(500)]), { filename: "a.mp3", contentType: "audio/mpeg" });
    expect(up.status, JSON.stringify(up.body)).toBe(201);
    const t = (await create(trk("Avec fichier", { url: up.body.url }))).body;
    expectApiError(await request(ctx.app).delete(`${BASE}/${t.id}`), 401, "UNAUTHORIZED");
    const del = await remove(t.id);
    expect(del.status).toBe(204);
    expect(del.text).toBe("");
    expectApiError(await remove(t.id), 404, "NOT_FOUND");
    expect(readdirSync(ctx.uploadDir)).toHaveLength(1);
    expect((await request(ctx.app).get(up.body.url)).status).toBe(200);
  });
});

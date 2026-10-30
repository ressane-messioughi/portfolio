import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ISO_RE, bearer, buildApp, detailPaths, expectApiError, login } from "./helpers.js";

let ctx: ReturnType<typeof buildApp>;
let token: string;
let auth: { Authorization: string };

beforeEach(async () => {
  ctx = buildApp();
  token = await login(ctx.app);
  auth = bearer(token);
});
afterEach(() => ctx.cleanup());

async function create(body: Record<string, unknown>) {
  return request(ctx.app).post("/api/projects").set(auth).send(body);
}

describe("POST /api/projects", () => {
  it("201 avec valeurs par défaut du contrat", async () => {
    const res = await create({ title: "  Mon Projet Été  " });
    expect(res.status).toBe(201);
    const p = res.body;
    expect(p).toMatchObject({
      title: "Mon Projet Été",
      slug: "mon-projet-ete",
      year: null,
      tagline: "",
      description: "",
      highlights: [],
      stack: [],
      coverImage: null,
      gallery: [],
      demoUrl: null,
      repoUrl: null,
      featured: false,
      published: true,
      order: 0,
    });
    expect(Number.isInteger(p.id)).toBe(true);
    expect(p.createdAt).toMatch(ISO_RE);
    expect(p.updatedAt).toMatch(ISO_RE);
  });

  it("order = max + 1", async () => {
    await create({ title: "A" });
    await create({ title: "B" });
    const c = await create({ title: "C" });
    expect(c.body.order).toBe(2);
  });

  it("stack : doublons retirés, ordre de saisie conservé", async () => {
    const res = await create({ title: "S", stack: ["React", "Node", "React", "Vite"] });
    expect(res.body.stack).toEqual(["React", "Node", "Vite"]);
  });

  it("champs inconnus ignorés, chaîne optionnelle vide → null", async () => {
    const res = await create({ title: "X", hacker: true, demoUrl: "", id: 999, order: 42 });
    expect(res.status).toBe(201);
    expect(res.body.hacker).toBeUndefined();
    expect(res.body.demoUrl).toBeNull();
    expect(res.body.id).not.toBe(999);
    expect(res.body.order).toBe(0);
  });

  it("slug généré déjà pris → suffixe -2, -3", async () => {
    expect((await create({ title: "Doublon" })).body.slug).toBe("doublon");
    expect((await create({ title: "Doublon" })).body.slug).toBe("doublon-2");
    expect((await create({ title: "Doublon" })).body.slug).toBe("doublon-3");
  });

  it("slug fourni déjà pris → 409 SLUG_TAKEN", async () => {
    await create({ title: "A", slug: "pris" });
    expectApiError(await create({ title: "B", slug: "pris" }), 409, "SLUG_TAKEN");
  });

  it.each([
    [{ title: "" }, "title"],
    [{ title: "a".repeat(151) }, "title"],
    [{ title: "T", slug: "Pas Valide" }, "slug"],
    [{ title: "T", slug: "-bord-" }, "slug"],
    [{ title: "T", year: 1989 }, "year"],
    [{ title: "T", year: 2026.5 }, "year"],
    [{ title: "T", tagline: "a".repeat(201) }, "tagline"],
    [{ title: "T", highlights: Array(13).fill("x") }, "highlights"],
    [{ title: "T", stack: Array(21).fill(0).map((_, i) => `t${i}`) }, "stack"],
    [{ title: "T", stack: ["a".repeat(41)] }, "stack.0"],
    [{ title: "T", coverImage: "javascript:alert(1)" }, "coverImage"],
    [{ title: "T", coverImage: "relatif.png" }, "coverImage"],
    [{ title: "T", gallery: ["ftp://x.fr/a.png"] }, "gallery.0"],
    [{ title: "T", demoUrl: "/local" }, "demoUrl"],
    [{ title: "T", repoUrl: "pas une url" }, "repoUrl"],
    [{ title: "T", featured: "oui" }, "featured"],
  ])("400 VALIDATION_ERROR %j → %s", async (body, path) => {
    const res = await create(body);
    expectApiError(res, 400, "VALIDATION_ERROR");
    expect(detailPaths(res)).toContain(path);
  });

  it("accepte coverImage http(s) et chemin /assets ou /uploads", async () => {
    const res = await create({
      title: "Img",
      coverImage: "/uploads/a.png",
      gallery: ["https://cdn.example.com/x.webp", "/assets/y.png"],
      demoUrl: "https://ressane.fr",
      repoUrl: "http://github.com/x/y",
      year: 2026,
    });
    expect(res.status).toBe(201);
    expect(res.body.gallery).toHaveLength(2);
  });
});

describe("GET /api/projects (visibilité, tri, filtres)", () => {
  beforeEach(async () => {
    await create({ title: "Public 1" });
    await create({ title: "Caché", published: false });
    await create({ title: "Vedette", featured: true });
  });

  it("anonyme : seulement publiés, même avec status=all", async () => {
    const res = await request(ctx.app).get("/api/projects?status=all");
    expect(res.status).toBe(200);
    expect(res.body.items.map((p: { title: string }) => p.title)).toEqual(["Public 1", "Vedette"]);
  });

  it("jeton invalide sur route optionnelle → ignoré (traité comme anonyme, pas 401)", async () => {
    const res = await request(ctx.app).get("/api/projects?status=all").set(bearer("invalide"));
    expect(res.status).toBe(200);
    expect(res.body.items).toHaveLength(2);
  });

  it("admin + status=all : tous ; admin sans status : publiés", async () => {
    const all = await request(ctx.app).get("/api/projects?status=all").set(auth);
    expect(all.body.items).toHaveLength(3);
    const def = await request(ctx.app).get("/api/projects").set(auth);
    expect(def.body.items).toHaveLength(2);
  });

  it("featured=true", async () => {
    const res = await request(ctx.app).get("/api/projects?featured=true");
    expect(res.body.items.map((p: { title: string }) => p.title)).toEqual(["Vedette"]);
  });

  it("GET /:slug — publié 200, non publié 404 en anonyme, 200 en admin", async () => {
    expect((await request(ctx.app).get("/api/projects/public-1")).status).toBe(200);
    expectApiError(await request(ctx.app).get("/api/projects/cache"), 404, "NOT_FOUND");
    expect((await request(ctx.app).get("/api/projects/cache").set(auth)).status).toBe(200);
    expectApiError(await request(ctx.app).get("/api/projects/inexistant"), 404, "NOT_FOUND");
  });
});

describe("PUT /api/projects/:id (remplacement complet)", () => {
  it("les champs omis reviennent au défaut, slug conservé si omis, order inchangé", async () => {
    await create({ title: "Zéro" });
    const created = await create({
      title: "Complet",
      tagline: "phrase",
      stack: ["React"],
      featured: true,
      year: 2025,
    });
    const res = await request(ctx.app).put(`/api/projects/${created.body.id}`).set(auth).send({ title: "Renommé", order: 99 });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      id: created.body.id,
      title: "Renommé",
      slug: "complet",
      tagline: "",
      stack: [],
      featured: false,
      year: null,
      published: true,
      order: 1,
    });
    expect(new Date(res.body.updatedAt).getTime()).toBeGreaterThanOrEqual(new Date(created.body.updatedAt).getTime());
  });

  it("slug fourni pris par un AUTRE projet → 409 ; son propre slug → 200", async () => {
    const a = await create({ title: "A" });
    await create({ title: "B" });
    expectApiError(await request(ctx.app).put(`/api/projects/${a.body.id}`).set(auth).send({ title: "A", slug: "b" }), 409, "SLUG_TAKEN");
    expect((await request(ctx.app).put(`/api/projects/${a.body.id}`).set(auth).send({ title: "A", slug: "a" })).status).toBe(200);
  });

  it("404 si inexistant, 400 si id non entier", async () => {
    expectApiError(await request(ctx.app).put("/api/projects/9999").set(auth).send({ title: "x" }), 404, "NOT_FOUND");
    expectApiError(await request(ctx.app).put("/api/projects/abc").set(auth).send({ title: "x" }), 400, "VALIDATION_ERROR");
    expectApiError(await request(ctx.app).put("/api/projects/1.5").set(auth).send({ title: "x" }), 400, "VALIDATION_ERROR");
  });
});

describe("PUT /api/projects/order", () => {
  it("réordonne (transaction) et renvoie tous les projets, y compris non publiés", async () => {
    const a = (await create({ title: "A" })).body.id;
    const b = (await create({ title: "B", published: false })).body.id;
    const c = (await create({ title: "C" })).body.id;
    const res = await request(ctx.app).put("/api/projects/order").set(auth).send({ ids: [c, a, b] });
    expect(res.status).toBe(200);
    expect(res.body.items.map((p: { id: number; order: number }) => [p.id, p.order])).toEqual([
      [c, 0],
      [a, 1],
      [b, 2],
    ]);
    const pub = await request(ctx.app).get("/api/projects");
    expect(pub.body.items.map((p: { title: string }) => p.title)).toEqual(["C", "A"]);
  });

  it("400 si ids incomplet, en double, ou inconnu — et rien n'est modifié", async () => {
    const a = (await create({ title: "A" })).body.id;
    const b = (await create({ title: "B" })).body.id;
    for (const ids of [[a], [a, a], [a, b, 9999], [b, 9999], [], "x"]) {
      expectApiError(await request(ctx.app).put("/api/projects/order").set(auth).send({ ids }), 400, "VALIDATION_ERROR");
    }
    const list = await request(ctx.app).get("/api/projects").set(auth);
    expect(list.body.items.map((p: { id: number }) => p.id)).toEqual([a, b]);
  });
});

describe("DELETE /api/projects/:id", () => {
  it("204 sans corps puis 404", async () => {
    const id = (await create({ title: "Jetable" })).body.id;
    const del = await request(ctx.app).delete(`/api/projects/${id}`).set(auth);
    expect(del.status).toBe(204);
    expect(del.text).toBe("");
    expectApiError(await request(ctx.app).delete(`/api/projects/${id}`).set(auth), 404, "NOT_FOUND");
    expectApiError(await request(ctx.app).get("/api/projects/jetable").set(auth), 404, "NOT_FOUND");
  });
});

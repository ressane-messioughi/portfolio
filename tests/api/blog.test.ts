import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ISO_RE, bearer, buildApp, detailPaths, expectApiError, login } from "./helpers.js";

let ctx: ReturnType<typeof buildApp>;
let auth: { Authorization: string };

beforeEach(async () => {
  ctx = buildApp();
  auth = bearer(await login(ctx.app));
});
afterEach(() => ctx.cleanup());

const words = (n: number) => Array.from({ length: n }, (_, i) => `mot${i}`).join(" ");

async function createPost(body: Record<string, unknown>) {
  return request(ctx.app).post("/api/blog/posts").set(auth).send({ content: "Contenu de test.", ...body });
}

describe("POST /api/blog/posts", () => {
  it("201 : brouillon par défaut, slug, tags, readingTime, extrait", async () => {
    const res = await createPost({
      title: "Écrire un Portfolio — en 2026 !",
      content: `# Titre\n\n**Gras** et [lien](https://x.fr). ${words(401)}`,
      tags: ["React", "react", "Node"],
    });
    expect(res.status).toBe(201);
    const p = res.body;
    expect(p.slug).toBe("ecrire-un-portfolio-en-2026");
    expect(p.status).toBe("draft");
    expect(p.publishedAt).toBeNull();
    expect(p.tags).toEqual(["react", "node"]);
    expect(p.readingTime).toBe(3); // ~406 mots / 200 → ceil = 3
    expect(typeof p.content).toBe("string");
    expect(p.excerpt.length).toBeLessThanOrEqual(201 + 1);
    expect(p.excerpt).not.toMatch(/[#*[\]]/);
    expect(p.excerpt.endsWith("…")).toBe(true);
    expect(p.createdAt).toMatch(ISO_RE);
    expect(p.coverImage).toBeNull();
  });

  it("readingTime ≥ 1 pour un contenu court", async () => {
    const res = await createPost({ title: "Court", content: "Deux mots" });
    expect(res.body.readingTime).toBe(1);
  });

  it("extrait fourni conservé", async () => {
    const res = await createPost({ title: "Ex", excerpt: "Mon extrait" });
    expect(res.body.excerpt).toBe("Mon extrait");
  });

  it("status published sans publishedAt → maintenant", async () => {
    const before = Date.now();
    const res = await createPost({ title: "Pub", status: "published" });
    expect(res.body.publishedAt).toMatch(ISO_RE);
    expect(new Date(res.body.publishedAt).getTime()).toBeGreaterThanOrEqual(before - 1000);
  });

  it("slug fourni pris → 409, slug généré pris → -2", async () => {
    await createPost({ title: "Même titre" });
    expect((await createPost({ title: "Même titre" })).body.slug).toBe("meme-titre-2");
    expectApiError(await createPost({ title: "Autre", slug: "meme-titre" }), 409, "SLUG_TAKEN");
  });

  it.each([
    [{ title: "" }, "title"],
    [{ title: "T", content: "" }, "content"],
    [{ title: "T", slug: "Mauvais Slug" }, "slug"],
    [{ title: "T", tags: Array(11).fill(0).map((_, i) => `t${i}`) }, "tags"],
    [{ title: "T", tags: ["ok", "a".repeat(31)] }, "tags.1"],
    [{ title: "T", status: "archived" }, "status"],
    [{ title: "T", excerpt: "a".repeat(301) }, "excerpt"],
    [{ title: "T", coverImage: "javascript:alert(1)" }, "coverImage"],
  ])("400 VALIDATION_ERROR %j → %s", async (body, path) => {
    const res = await createPost(body);
    expectApiError(res, 400, "VALIDATION_ERROR");
    expect(detailPaths(res)).toContain(path);
  });
});

describe("GET /api/blog/posts", () => {
  beforeEach(async () => {
    await createPost({ title: "Ancien", status: "published", publishedAt: "2025-01-01T10:00:00.000Z", tags: ["react"] });
    await createPost({ title: "Récent", status: "published", publishedAt: "2026-06-01T10:00:00.000Z", tags: ["React", "node"], excerpt: "Spécial vite" });
    await createPost({ title: "Brouillon secret", tags: ["react", "secret"] });
  });

  it("anonyme : publiés uniquement, triés publishedAt DESC, enveloppe paginée, sans content", async () => {
    const res = await request(ctx.app).get("/api/blog/posts?status=all");
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ page: 1, limit: 10, total: 2, totalPages: 1 });
    expect(res.body.items.map((p: { title: string }) => p.title)).toEqual(["Récent", "Ancien"]);
    expect(res.body.items[0].content).toBeUndefined();
  });

  it("admin status=all : brouillons en dernier ; status=draft", async () => {
    const all = await request(ctx.app).get("/api/blog/posts?status=all").set(auth);
    expect(all.body.items.map((p: { title: string }) => p.title)).toEqual(["Récent", "Ancien", "Brouillon secret"]);
    const drafts = await request(ctx.app).get("/api/blog/posts?status=draft").set(auth);
    expect(drafts.body.items.map((p: { title: string }) => p.title)).toEqual(["Brouillon secret"]);
  });

  it("pagination limit/page et totalPages", async () => {
    const res = await request(ctx.app).get("/api/blog/posts?limit=1&page=2");
    expect(res.body).toMatchObject({ page: 2, limit: 1, total: 2, totalPages: 2 });
    expect(res.body.items).toHaveLength(1);
    expect(res.body.items[0].title).toBe("Ancien");
    const empty = await request(ctx.app).get("/api/blog/posts?tag=inconnu");
    expect(empty.body).toMatchObject({ items: [], total: 0, totalPages: 1 });
  });

  it("400 pour limit hors bornes ou page invalide", async () => {
    expectApiError(await request(ctx.app).get("/api/blog/posts?limit=51"), 400, "VALIDATION_ERROR");
    expectApiError(await request(ctx.app).get("/api/blog/posts?limit=0"), 400, "VALIDATION_ERROR");
    expectApiError(await request(ctx.app).get("/api/blog/posts?page=0"), 400, "VALIDATION_ERROR");
  });

  it("filtre tag (insensible à la casse) et q (title + excerpt)", async () => {
    const byTag = await request(ctx.app).get("/api/blog/posts?tag=NODE");
    expect(byTag.body.items.map((p: { title: string }) => p.title)).toEqual(["Récent"]);
    const byQ = await request(ctx.app).get("/api/blog/posts?q=spécial");
    expect(byQ.body.items.map((p: { title: string }) => p.title)).toEqual(["Récent"]);
    const byTitle = await request(ctx.app).get("/api/blog/posts?q=anc");
    expect(byTitle.body.items.map((p: { title: string }) => p.title)).toEqual(["Ancien"]);
  });

  it("GET /:slug : publié 200 avec content ; brouillon 404 anonyme, 200 admin", async () => {
    const ok = await request(ctx.app).get("/api/blog/posts/ancien");
    expect(ok.status).toBe(200);
    expect(ok.body.content).toBe("Contenu de test.");
    expectApiError(await request(ctx.app).get("/api/blog/posts/brouillon-secret"), 404, "NOT_FOUND");
    expectApiError(await request(ctx.app).get("/api/blog/posts/brouillon-secret").set(bearer("invalide")), 404, "NOT_FOUND");
    expect((await request(ctx.app).get("/api/blog/posts/brouillon-secret").set(auth)).status).toBe(200);
  });

  it("GET /api/blog/tags : publiés seulement, count DESC puis tag ASC", async () => {
    const res = await request(ctx.app).get("/api/blog/tags");
    expect(res.status).toBe(200);
    expect(res.body.items).toEqual([
      { tag: "react", count: 2 },
      { tag: "node", count: 1 },
    ]);
  });
});

describe("PATCH / DELETE /api/blog/posts/:id", () => {
  it("publication puis dépublication : publishedAt défini puis conservé ; updatedAt évolue", async () => {
    const created = (await createPost({ title: "Cycle" })).body;
    await new Promise((r) => setTimeout(r, 15));
    const pub = await request(ctx.app).patch(`/api/blog/posts/${created.id}`).set(auth).send({ status: "published" });
    expect(pub.status).toBe(200);
    expect(pub.body.publishedAt).toMatch(ISO_RE);
    expect(new Date(pub.body.updatedAt).getTime()).toBeGreaterThan(new Date(created.updatedAt).getTime());
    const draft = await request(ctx.app).patch(`/api/blog/posts/${created.id}`).set(auth).send({ status: "draft" });
    expect(draft.body.status).toBe("draft");
    expect(draft.body.publishedAt).toBe(pub.body.publishedAt);
  });

  it("PATCH partiel : seuls les champs fournis changent ; null efface coverImage", async () => {
    const created = (await createPost({ title: "Partiel", coverImage: "/assets/a.png", tags: ["x"] })).body;
    const res = await request(ctx.app).patch(`/api/blog/posts/${created.id}`).set(auth).send({ coverImage: null });
    expect(res.body).toMatchObject({ title: "Partiel", coverImage: null, tags: ["x"], slug: "partiel" });
  });

  it("PATCH vide → 400 ; slug pris → 409 ; inexistant → 404 ; id non entier → 400", async () => {
    const a = (await createPost({ title: "A" })).body;
    await createPost({ title: "B" });
    expectApiError(await request(ctx.app).patch(`/api/blog/posts/${a.id}`).set(auth).send({}), 400, "VALIDATION_ERROR");
    expectApiError(await request(ctx.app).patch(`/api/blog/posts/${a.id}`).set(auth).send({ slug: "b" }), 409, "SLUG_TAKEN");
    expectApiError(await request(ctx.app).patch("/api/blog/posts/9999").set(auth).send({ title: "x" }), 404, "NOT_FOUND");
    expectApiError(await request(ctx.app).patch("/api/blog/posts/abc").set(auth).send({ title: "x" }), 400, "VALIDATION_ERROR");
  });

  it("DELETE 204 puis 404", async () => {
    const a = (await createPost({ title: "Supp" })).body;
    const del = await request(ctx.app).delete(`/api/blog/posts/${a.id}`).set(auth);
    expect(del.status).toBe(204);
    expect(del.text).toBe("");
    expectApiError(await request(ctx.app).delete(`/api/blog/posts/${a.id}`).set(auth), 404, "NOT_FOUND");
  });
});

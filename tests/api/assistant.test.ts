import request from "supertest";
import { afterEach, describe, expect, it } from "vitest";
import { ISO_RE, bearer, buildApp, detailPaths, expectApiError, login } from "./helpers.js";

/** Q39 — API v1.11 §6 quattuordecies : Assistant « Ressane Code », `/api/assistant/qa` (CRUD, ordre, 300 max, seed CONTENT §15). Aucun LLM. */

const BASE = "/api/assistant/qa";
const KEYS = ["answer", "createdAt", "id", "order", "published", "question", "tags", "updatedAt", "variants"];
const SEED = ["Qui es-tu ?", "Quelles sont tes compétences ?", "Quels projets as-tu réalisés ?", "Où trouver ton CV ?", "Comment te contacter ?", "Comment ce portfolio est-il fait ?"];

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
const qa = (extra: Record<string, unknown> = {}) => ({ question: "Quel est ton plat préféré ?", answer: "Les **pâtes**.", ...extra });
async function wipe() {
  for (const q of await adminList()) expect((await request(ctx.app).delete(`${BASE}/${q.id}`).set(auth)).status).toBe(204);
}

describe("seed (CONTENT §15)", () => {
  it("6 Q&R publiées dans l'ordre ; CV → cvUrl / `cv download` ; portfolio → stack (MapLibre compris)", async () => {
    await setup();
    const items = await adminList();
    expect(items.map((q) => q.question)).toEqual(SEED);
    for (const q of items) expect(q.published).toBe(true);
    expect(items.map((q) => q.order)).toEqual([0, 1, 2, 3, 4, 5]);
    const cv = items.find((q) => q.question === "Où trouver ton CV ?")!;
    expect(cv.answer).toMatch(/cv download/);
    const stack = items.find((q) => q.question === "Comment ce portfolio est-il fait ?")!;
    for (const t of ["React", "Vite", "TypeScript", "Express", "SQLite", "three.js", "MapLibre"]) expect(stack.answer).toContain(t);
    expect(JSON.stringify(items), "aucune marque Anthropic / Claude").not.toMatch(/anthropic|claude/i);
  });
});

describe("CRUD admin", () => {
  it("POST 201 : forme exacte, défauts (variants [], tags [], published true), order = max + 1", async () => {
    await setup();
    await wipe();
    const r = await create(qa());
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    expect(Object.keys(r.body).sort()).toEqual(KEYS);
    expect(r.body).toMatchObject({ question: "Quel est ton plat préféré ?", answer: "Les **pâtes**.", variants: [], tags: [], published: true, order: 0 });
    expect(r.body.createdAt).toMatch(ISO_RE);
    expect((await create(qa({ question: "Deux ?" }))).body.order).toBe(1);
  });

  it("variants et tags conservés ; Markdown et HTML stockés tels quels (rendu assaini côté client)", async () => {
    await setup();
    const answer = "# Titre\n\n<script>alert(1)</script> [lien](javascript:alert(1))";
    const r = await create(qa({ variants: ["plat favori", "tu manges quoi"], tags: ["perso", "food-2"], answer }));
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ variants: ["plat favori", "tu manges quoi"], tags: ["perso", "food-2"], answer });
  });

  it("PATCH partiel (variants/tags remplacés entièrement) ; 404 ; DELETE 204 puis 404", async () => {
    await setup();
    const q = (await create(qa({ variants: ["a", "b"], tags: ["x"] }))).body;
    const u = await update(q.id, { variants: ["c"] });
    expect(u.status, JSON.stringify(u.body)).toBe(200);
    expect(u.body).toMatchObject({ variants: ["c"], tags: ["x"], question: q.question, answer: q.answer });
    expect((await update(q.id, { published: false })).body.published).toBe(false);
    expectApiError(await update(999999, { answer: "x" }), 404, "NOT_FOUND");
    expect((await request(ctx.app).delete(`${BASE}/${q.id}`).set(auth)).status).toBe(204);
    expectApiError(await request(ctx.app).delete(`${BASE}/${q.id}`).set(auth), 404, "NOT_FOUND");
  });

  it("PUT /order : tous les ids → order = index ; incomplet / doublon / inconnu → 400", async () => {
    await setup();
    const ids = (await adminList()).map((q) => q.id);
    const rev = [...ids].reverse();
    const r = await request(ctx.app).put(`${BASE}/order`).set(auth).send({ ids: rev });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect((r.body.items as any[]).map((q) => q.id)).toEqual(rev);
    expect((await adminList()).map((q) => q.id)).toEqual(rev);
    for (const bad of [ids.slice(1), [...ids, ids[0]], [...ids, 999999], []])
      expectApiError(await request(ctx.app).put(`${BASE}/order`).set(auth).send({ ids: bad }), 400, "VALIDATION_ERROR");
  });

  it("anonyme : écritures → 401", async () => {
    await setup();
    const id = (await adminList())[0].id;
    expectApiError(await request(ctx.app).post(BASE).send(qa()), 401, "UNAUTHORIZED");
    expectApiError(await request(ctx.app).patch(`${BASE}/${id}`).send({ answer: "x" }), 401, "UNAUTHORIZED");
    expectApiError(await request(ctx.app).delete(`${BASE}/${id}`), 401, "UNAUTHORIZED");
    expectApiError(await request(ctx.app).put(`${BASE}/order`).send({ ids: [id] }), 401, "UNAUTHORIZED");
  });

  it("300 entrées maximum : la 301e → 400 path \"\"", async () => {
    await setup();
    await wipe();
    for (let i = 0; i < 300; i++) expect((await create(qa({ question: `Q${i}` }))).status, `Q&R ${i + 1}`).toBe(201);
    const r = await create(qa({ question: "De trop" }));
    expectApiError(r, 400, "VALIDATION_ERROR");
    expect(detailPaths(r)).toEqual([""]);
  }, 60_000);
});

describe("GET public", () => {
  it("publiées seulement, tri order puis id ; status=all ignoré en anonyme", async () => {
    await setup();
    await wipe();
    await create(qa({ question: "A" }));
    await create(qa({ question: "B", published: false }));
    await create(qa({ question: "C" }));
    const anon = await request(ctx.app).get(`${BASE}?status=all`);
    expect(anon.status).toBe(200);
    expect((anon.body.items as any[]).map((q) => q.question)).toEqual(["A", "C"]);
    expect((await adminList()).map((q) => q.question)).toEqual(["A", "B", "C"]);
  });
});

describe("validations (400)", () => {
  const cases: Array<[string, Record<string, unknown>, string]> = [
    ["question vide", { question: "" }, "question"],
    ["question > 200", { question: "q".repeat(201) }, "question"],
    ["answer vide", { answer: "" }, "answer"],
    ["answer > 5000", { answer: "a".repeat(5001) }, "answer"],
    ["variants > 20", { variants: Array.from({ length: 21 }, (_, i) => `v${i}`) }, "variants"],
    ["variante vide", { variants: [""] }, "variants.0"],
    ["variante > 200", { variants: ["v".repeat(201)] }, "variants.0"],
    ["variants non tableau", { variants: "a" }, "variants"],
    ["tags > 10", { tags: Array.from({ length: 11 }, (_, i) => `t${i}`) }, "tags"],
    ["tag majuscule", { tags: ["Perso"] }, "tags.0"],
    ["tag espace", { tags: ["mon tag"] }, "tags.0"],
    ["tag > 30", { tags: ["t".repeat(31)] }, "tags.0"],
    ["published non booléen", { published: "true" }, "published"],
  ];
  it.each(cases)("%s → path %s", async (_l, extra, p) => {
    await setup();
    const r = await create(qa(extra));
    expectApiError(r, 400, "VALIDATION_ERROR");
    expect(detailPaths(r)).toContain(p);
  });

  it("question ou answer absente → 400", async () => {
    await setup();
    for (const k of ["question", "answer"]) {
      const body: Record<string, unknown> = qa();
      delete body[k];
      const r = await create(body);
      expectApiError(r, 400, "VALIDATION_ERROR");
      expect(detailPaths(r)).toContain(k);
    }
  });

  it("bornes acceptées : question 200, answer 5000, 20 variantes de 200, 10 tags de 30", async () => {
    await setup();
    const r = await create(
      qa({ question: "q".repeat(200), answer: "a".repeat(5000), variants: Array.from({ length: 20 }, (_, i) => `${i}`.padEnd(200, "v")), tags: Array.from({ length: 10 }, (_, i) => `${i}`.padEnd(30, "t")) }),
    );
    expect(r.status, JSON.stringify(r.body).slice(0, 300)).toBe(201);
  });
});

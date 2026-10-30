import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ISO_RE, bearer, buildApp, detailPaths, expectApiError, login, parisDay } from "./helpers.js";

let ctx: ReturnType<typeof buildApp>;
let auth: { Authorization: string };

beforeEach(async () => {
  ctx = buildApp();
  auth = bearer(await login(ctx.app));
});
afterEach(() => ctx.cleanup());

const create = (body: Record<string, unknown>) => request(ctx.app).post("/api/prospects").set(auth).send(body);
const names = (res: request.Response) => res.body.items.map((p: { name: string }) => p.name);

describe("POST /api/prospects", () => {
  it("201 avec défauts du contrat", async () => {
    const res = await create({ name: "  Alice  " });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      name: "Alice",
      company: null,
      email: null,
      phone: null,
      website: null,
      source: "other",
      status: "new",
      estimatedValue: null,
      notes: "",
      nextFollowUp: null,
      lastContactedAt: null,
    });
    expect(res.body.createdAt).toMatch(ISO_RE);
    expect(res.body.updatedAt).toMatch(ISO_RE);
  });

  it("chaîne optionnelle vide → null, sauf notes qui reste \"\"", async () => {
    const res = await create({ name: "B", company: "", email: "", notes: "" });
    expect(res.body).toMatchObject({ company: null, email: null, notes: "" });
  });

  it("champs complets acceptés", async () => {
    const res = await create({
      name: "Client",
      company: "ACME",
      email: "c@acme.fr",
      phone: "+33 (0)6 12-34.56",
      website: "https://acme.fr",
      source: "contact_form",
      status: "proposal",
      estimatedValue: 1234.5,
      notes: "**markdown**",
      nextFollowUp: "2026-12-01",
      lastContactedAt: "2026-02-28",
    });
    expect(res.status).toBe(201);
    expect(res.body.estimatedValue).toBe(1234.5);
  });

  it.each([
    [{ name: "" }, "name"],
    [{ name: "N", email: "x" }, "email"],
    [{ name: "N", phone: "06 12 abc" }, "phone"],
    [{ name: "N", phone: "0".repeat(31) }, "phone"],
    [{ name: "N", website: "acme.fr" }, "website"],
    [{ name: "N", source: "twitter" }, "source"],
    [{ name: "N", status: "done" }, "status"],
    [{ name: "N", estimatedValue: -1 }, "estimatedValue"],
    [{ name: "N", estimatedValue: 10_000_001 }, "estimatedValue"],
    [{ name: "N", estimatedValue: 10.123 }, "estimatedValue"],
    [{ name: "N", nextFollowUp: "2026-02-30" }, "nextFollowUp"],
    [{ name: "N", nextFollowUp: "01/12/2026" }, "nextFollowUp"],
    [{ name: "N", lastContactedAt: "2026-13-01" }, "lastContactedAt"],
    [{ name: "N", notes: "a".repeat(10001) }, "notes"],
  ])("400 VALIDATION_ERROR %j → %s", async (body, path) => {
    const res = await create(body);
    expectApiError(res, 400, "VALIDATION_ERROR");
    expect(detailPaths(res)).toContain(path);
  });
});

describe("GET/PATCH/DELETE /api/prospects/:id", () => {
  it("cycle complet", async () => {
    const p = (await create({ name: "Cycle", company: "Co", estimatedValue: 100 })).body;
    expect((await request(ctx.app).get(`/api/prospects/${p.id}`).set(auth)).body.name).toBe("Cycle");

    await new Promise((r) => setTimeout(r, 15));
    const patched = await request(ctx.app).patch(`/api/prospects/${p.id}`).set(auth).send({ status: "contacted", company: null });
    expect(patched.status).toBe(200);
    expect(patched.body).toMatchObject({ status: "contacted", company: null, estimatedValue: 100, name: "Cycle" });
    expect(new Date(patched.body.updatedAt).getTime()).toBeGreaterThan(new Date(p.updatedAt).getTime());

    expectApiError(await request(ctx.app).patch(`/api/prospects/${p.id}`).set(auth).send({}), 400, "VALIDATION_ERROR");
    expectApiError(await request(ctx.app).patch(`/api/prospects/${p.id}`).set(auth).send({ status: "x" }), 400, "VALIDATION_ERROR");
    expectApiError(await request(ctx.app).patch("/api/prospects/9999").set(auth).send({ name: "x" }), 404, "NOT_FOUND");

    expect((await request(ctx.app).delete(`/api/prospects/${p.id}`).set(auth)).status).toBe(204);
    expectApiError(await request(ctx.app).get(`/api/prospects/${p.id}`).set(auth), 404, "NOT_FOUND");
    expectApiError(await request(ctx.app).get("/api/prospects/abc").set(auth), 400, "VALIDATION_ERROR");
    expectApiError(await request(ctx.app).get("/api/prospects/0").set(auth), 400, "VALIDATION_ERROR");
  });
});

describe("GET /api/prospects (filtres, tri) et /stats", () => {
  beforeEach(async () => {
    await create({ name: "Bruno", status: "new", source: "linkedin", nextFollowUp: parisDay(-2), estimatedValue: 1000 });
    await create({ name: "Alice", status: "contacted", source: "email", nextFollowUp: parisDay(0), estimatedValue: 500, notes: "aime les chats" });
    await create({ name: "Chloé", status: "won", nextFollowUp: parisDay(-5), estimatedValue: 9000 });
    await create({ name: "David", status: "lost", estimatedValue: 50 });
    await create({ name: "Emma", status: "meeting", nextFollowUp: parisDay(3), company: "Studio Chat" });
    await create({ name: "Farid", status: "proposal" });
  });

  it("enveloppe paginée, limit défaut 50, max 200", async () => {
    const res = await request(ctx.app).get("/api/prospects").set(auth);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ page: 1, limit: 50, total: 6, totalPages: 1 });
    expectApiError(await request(ctx.app).get("/api/prospects?limit=201").set(auth), 400, "VALIDATION_ERROR");
    const p = await request(ctx.app).get("/api/prospects?limit=4&page=2").set(auth);
    expect(p.body).toMatchObject({ page: 2, limit: 4, totalPages: 2 });
    expect(p.body.items).toHaveLength(2);
  });

  it("status CSV, source, q", async () => {
    expect(names(await request(ctx.app).get("/api/prospects?status=new,contacted&sort=name").set(auth))).toEqual(["Alice", "Bruno"]);
    expect(names(await request(ctx.app).get("/api/prospects?source=linkedin").set(auth))).toEqual(["Bruno"]);
    expect(names(await request(ctx.app).get("/api/prospects?q=chat&sort=name").set(auth))).toEqual(["Alice", "Emma"]);
    expectApiError(await request(ctx.app).get("/api/prospects?status=new,foo").set(auth), 400, "VALIDATION_ERROR");
    expectApiError(await request(ctx.app).get("/api/prospects?source=foo").set(auth), 400, "VALIDATION_ERROR");
  });

  it("due=true : relance ≤ aujourd'hui hors won/lost", async () => {
    const res = await request(ctx.app).get("/api/prospects?due=true&sort=nextFollowUp").set(auth);
    expect(names(res)).toEqual(["Bruno", "Alice"]);
  });

  it("sort=nextFollowUp : asc par défaut, nulls en dernier (asc et desc)", async () => {
    const asc = names(await request(ctx.app).get("/api/prospects?sort=nextFollowUp").set(auth));
    expect(asc.slice(0, 4)).toEqual(["Chloé", "Bruno", "Alice", "Emma"]);
    expect(asc.slice(4).sort()).toEqual(["David", "Farid"]);
    const desc = names(await request(ctx.app).get("/api/prospects?sort=nextFollowUp&order=desc").set(auth));
    expect(desc.slice(0, 4)).toEqual(["Emma", "Alice", "Bruno", "Chloé"]);
    expect(desc.slice(4).sort()).toEqual(["David", "Farid"]);
  });

  it("sort=estimatedValue desc par défaut, nulls en dernier", async () => {
    const res = names(await request(ctx.app).get("/api/prospects?sort=estimatedValue").set(auth));
    expect(res.slice(0, 4)).toEqual(["Chloé", "Bruno", "Alice", "David"]);
    const asc = names(await request(ctx.app).get("/api/prospects?sort=estimatedValue&order=asc").set(auth));
    expect(asc.slice(0, 4)).toEqual(["David", "Alice", "Bruno", "Chloé"]);
  });

  it("sort=name asc par défaut", async () => {
    const res = names(await request(ctx.app).get("/api/prospects?sort=name").set(auth));
    expect(res).toEqual(["Alice", "Bruno", "Chloé", "David", "Emma", "Farid"]);
  });

  it("sort / order invalides → 400", async () => {
    expectApiError(await request(ctx.app).get("/api/prospects?sort=email").set(auth), 400, "VALIDATION_ERROR");
    expectApiError(await request(ctx.app).get("/api/prospects?order=up").set(auth), 400, "VALIDATION_ERROR");
  });

  it("stats : 6 clés byStatus, due, overdue, pipelineValue", async () => {
    const res = await request(ctx.app).get("/api/prospects/stats").set(auth);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      total: 6,
      byStatus: { new: 1, contacted: 1, meeting: 1, proposal: 1, won: 1, lost: 1 },
      due: 2,
      overdue: 1,
      pipelineValue: 1500,
    });
  });
});

describe("GET /api/prospects/stats (base vide)", () => {
  it("toutes les clés à 0", async () => {
    const res = await request(ctx.app).get("/api/prospects/stats").set(auth);
    expect(res.body).toEqual({
      total: 0,
      byStatus: { new: 0, contacted: 0, meeting: 0, proposal: 0, won: 0, lost: 0 },
      due: 0,
      overdue: 0,
      pipelineValue: 0,
    });
  });
});

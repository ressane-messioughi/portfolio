import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { bearer, buildApp, expectApiError, login } from "./helpers.js";

/**
 * Q46 (Corbeille) — API v1.12 §6 quindecies « Corbeille = Finder » (`/api/trash`) :
 * arbre plat, `hidden` invisible anonyme, nom unique par dossier insensible à la casse (`409 NAME_TAKEN`),
 * caractères interdits, déplacement avec refus des cycles, suppression récursive, profondeur ≤ 8, ≤ 500 nœuds.
 */

const BASE = "/api/trash";
let ctx: ReturnType<typeof buildApp>;
let auth: { Authorization: string };
beforeEach(async () => {
  ctx = buildApp();
  auth = bearer(await login(ctx.app));
});
afterEach(() => ctx?.cleanup());

type Obj = Record<string, unknown>;
type Node = { id: number; parentId: number | null; kind: string; name: string; hidden: boolean };
const add = (body: Obj) => request(ctx.app).post(BASE).set(auth).send({ parentId: null, hidden: false, ...body });
const folder = async (name: string, parentId: number | null = null, extra: Obj = {}) => {
  const r = await add({ kind: "folder", name, parentId, content: null, fileUrl: null, ...extra });
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  return r.body as Node;
};
const text = (name: string, parentId: number | null = null, extra: Obj = {}) => add({ kind: "text", name, parentId, content: "Note brute <script>x</script>", fileUrl: null, ...extra });
const tree = async (withAuth = false) => {
  const r = withAuth ? await request(ctx.app).get(BASE).set(auth) : await request(ctx.app).get(BASE);
  expect(r.status).toBe(200);
  return (r.body.items ?? r.body) as Node[];
};
const move = (id: number, parentId: number | null) => request(ctx.app).patch(`${BASE}/${id}`).set(auth).send({ parentId });

describe("/api/trash", () => {
  it("création (dossier, texte, fichier) ; arbre plat public ; `hidden` absent pour l'anonyme ; écriture anonyme → 401", async () => {
    expect((await request(ctx.app).post(BASE).send({ kind: "folder", name: "x", parentId: null })).status).toBe(401);
    const docs = await folder("Documents");
    const t = await text("lisez-moi.txt", docs.id);
    expect(t.status, JSON.stringify(t.body)).toBe(201);
    expect(t.body.content).toBe("Note brute <script>x</script>");
    const f = await add({ kind: "file", name: "cv.pdf", parentId: docs.id, content: null, fileUrl: "/uploads/cv.pdf" });
    expect(f.status, JSON.stringify(f.body)).toBe(201);
    await folder("Secret", null, { hidden: true });
    expect((await tree()).map((n) => n.name).sort()).toEqual(["Documents", "cv.pdf", "lisez-moi.txt"]);
    expect((await tree(true)).map((n) => n.name)).toContain("Secret");
  });

  it("nom unique par dossier, insensible à la casse → 409 NAME_TAKEN ; même nom dans un autre dossier accepté ; renommage aussi vérifié", async () => {
    const a = await folder("Projets");
    expectApiError(await add({ kind: "folder", name: "PROJETS", content: null, fileUrl: null }), 409, "NAME_TAKEN");
    expect((await text("Projets", a.id)).status).toBe(201);
    const b = await folder("Archives");
    expectApiError(await request(ctx.app).patch(`${BASE}/${b.id}`).set(auth).send({ name: "projets" }), 409, "NAME_TAKEN");
    const inA = (await text("note", a.id)).body as Node;
    expect((await text("note", b.id)).status).toBe(201);
    expectApiError(await move(inA.id, b.id), 409, "NAME_TAKEN");
  });

  it.each<[string, Obj]>([
    ["nom vide", { kind: "folder", name: "", content: null, fileUrl: null }],
    ["nom > 120", { kind: "folder", name: "n".repeat(121), content: null, fileUrl: null }],
    ["nom avec /", { kind: "folder", name: "a/b", content: null, fileUrl: null }],
    ["nom avec caractère de contrôle", { kind: "folder", name: "a\u0007b", content: null, fileUrl: null }],
    ["nom avec saut de ligne", { kind: "folder", name: "a\nb", content: null, fileUrl: null }],
    ["nom « . » (R-60)", { kind: "folder", name: ".", content: null, fileUrl: null }],
    ["nom « .. » (R-60)", { kind: "folder", name: "..", content: null, fileUrl: null }],
    ["nom avec bidi U+202E (R-60)", { kind: "text", name: "facture\u202Efdp.txt", content: "", fileUrl: null }],
    ["nom avec U+007F", { kind: "folder", name: "a\u007fb", content: null, fileUrl: null }],
    ["fichier avec .. (R-54)", { kind: "file", name: "f", content: null, fileUrl: "/uploads/../e2e.db" }],
    ["kind inconnu", { kind: "link", name: "x", content: null, fileUrl: null }],
    ["texte > 20000", { kind: "text", name: "t", content: "x".repeat(20_001), fileUrl: null }],
    ["fichier externe", { kind: "file", name: "f", content: null, fileUrl: "https://exemple.org/f.pdf" }],
    ["fichier javascript:", { kind: "file", name: "f", content: null, fileUrl: "javascript:alert(1)" }],
    ["fichier hors /uploads", { kind: "file", name: "f", content: null, fileUrl: "/api/settings" }],
    ["parent inexistant", { kind: "folder", name: "x", parentId: 9999, content: null, fileUrl: null }],
  ])("%s → 400", async (_l, body) => {
    const r = await add(body);
    expect([400, 404]).toContain(r.status);
    if (r.status === 400) expectApiError(r, 400, "VALIDATION_ERROR");
  });

  it("sous-arbre d'un nœud hidden masqué côté serveur pour l'anonyme (R-60), visible pour l'admin", async () => {
    const secret = await folder("Privé", null, { hidden: true });
    const sub = await folder("Sous-dossier", secret.id);
    expect((await text("note visible ?", sub.id)).status).toBe(201);
    await folder("Public");
    const anon = await request(ctx.app).get(BASE);
    expect((anon.body.items ?? anon.body).map((n: Node) => n.name)).toEqual(["Public"]);
    expect(JSON.stringify(anon.body)).not.toMatch(/Privé|Sous-dossier|note visible/);
    expect((await tree(true)).map((n) => n.name).sort()).toEqual(["Privé", "Public", "Sous-dossier", "note visible ?"]);
  });

  it("parent de type texte refusé (un fichier ne contient rien)", async () => {
    const t = (await text("note")).body as Node;
    const r = await text("dedans", t.id);
    expect(r.status).toBe(400);
  });

  it("déplacement : cycle (dans soi-même ou un descendant) → 400 ; déplacement valide → 200", async () => {
    const a = await folder("A");
    const b = await folder("B", a.id);
    const c = await folder("C", b.id);
    expectApiError(await move(a.id, a.id), 400, "VALIDATION_ERROR");
    expectApiError(await move(a.id, c.id), 400, "VALIDATION_ERROR");
    expectApiError(await move(a.id, b.id), 400, "VALIDATION_ERROR");
    const r = await move(c.id, null);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.parentId).toBeNull();
  });

  it("DELETE récursif : le dossier et toute sa descendance disparaissent ; 404 ensuite", async () => {
    const a = await folder("A");
    const b = await folder("B", a.id);
    await text("t1", a.id);
    await text("t2", b.id);
    const keep = await folder("Garder");
    expect((await request(ctx.app).delete(`${BASE}/${a.id}`)).status).toBe(401);
    expect((await request(ctx.app).delete(`${BASE}/${a.id}`).set(auth)).status).toBe(204);
    expect((await tree(true)).map((n) => n.id)).toEqual([keep.id]);
    expectApiError(await request(ctx.app).delete(`${BASE}/${b.id}`).set(auth), 404, "NOT_FOUND");
  });

  it("profondeur ≤ 8 : le 9ᵉ niveau est refusé, à la création comme au déplacement", async () => {
    let parent: number | null = null;
    const ids: number[] = [];
    for (let d = 1; d <= 8; d++) {
      const f: Node = await folder(`N${d}`, parent);
      ids.push(f.id);
      parent = f.id;
    }
    expect((await add({ kind: "folder", name: "N9", parentId: parent, content: null, fileUrl: null })).status).toBe(400);
    const sub = await folder("Sous");
    await folder("SousSous", sub.id);
    expect((await move(sub.id, ids[6])).status, "7 + 2 niveaux = 9").toBe(400);
  });

  it("≤ 500 nœuds : le 501ᵉ → 400", async () => {
    const box = await folder("Boite");
    for (let i = 1; i < 500; i++) expect((await text(`n${i}`, box.id)).status).toBe(201);
    expect((await text("trop", box.id)).status).toBe(400);
  });
});

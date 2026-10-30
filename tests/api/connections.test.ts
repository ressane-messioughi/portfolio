import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { bearer, buildApp, detailPaths, expectApiError, login } from "./helpers.js";

/**
 * Q46 (barre de menus) — API v1.12 §6 quindecies :
 * - `/api/connections` (menu Wi-Fi) : public trié par `order`, CRUD admin, LinkedIn requis et strict (R-49), photo `/uploads` ou https, ≤ 100 ;
 * - réglage `statusBar` (disponibilité, batterie, Wi-Fi) : défauts, fusion par champ, bornes.
 */

const BASE = "/api/connections";
let ctx: ReturnType<typeof buildApp>;
let auth: { Authorization: string };
beforeEach(async () => {
  ctx = buildApp();
  auth = bearer(await login(ctx.app));
});
afterEach(() => ctx?.cleanup());

type Obj = Record<string, unknown>;
const conn = (extra: Obj = {}) => ({ firstName: "Alice", lastName: "Martin", role: "Développeuse front", photoUrl: null, linkedinUrl: "https://www.linkedin.com/in/alice", ...extra });
const create = (extra: Obj = {}) => request(ctx.app).post(BASE).set(auth).send(conn(extra));
const KEYS = ["createdAt", "firstName", "id", "lastName", "linkedinUrl", "order", "photoUrl", "role", "signal", "updatedAt"];

describe("/api/connections", () => {
  it("POST 201 (signal 3 par défaut) ; GET public trié par order ; anonyme ne peut pas écrire", async () => {
    expect((await request(ctx.app).post(BASE).send(conn())).status).toBe(401);
    const a = await create();
    expect(a.status, JSON.stringify(a.body)).toBe(201);
    expect(Object.keys(a.body).sort()).toEqual(KEYS);
    expect(a.body.signal).toBe(3);
    const b = (await create({ firstName: "Bruno", photoUrl: "/uploads/bruno.jpg", signal: 1, linkedinUrl: "https://linkedin.com/in/bruno" })).body;
    const c = (await create({ firstName: "Chloé", photoUrl: "/uploads/chloe.webp", role: null })).body;
    expect((await request(ctx.app).put(`${BASE}/order`).set(auth).send({ ids: [c.id, a.body.id, b.id] })).status).toBe(200);
    const pub = await request(ctx.app).get(BASE);
    expect(pub.status).toBe(200);
    expect((pub.body.items as Obj[]).map((x) => x.firstName)).toEqual(["Chloé", "Alice", "Bruno"]);
    for (const ids of [[a.body.id], [a.body.id, b.id, c.id, 999], [a.body.id, a.body.id, b.id]])
      expectApiError(await request(ctx.app).put(`${BASE}/order`).set(auth).send({ ids }), 400, "VALIDATION_ERROR");
  });

  it.each<[string, Obj, string]>([
    ["linkedinUrl absent", { linkedinUrl: undefined }, "linkedinUrl"],
    ["LinkedIn http:", { linkedinUrl: "http://www.linkedin.com/in/a" }, "linkedinUrl"],
    ["LinkedIn evillinkedin.com", { linkedinUrl: "https://evillinkedin.com/in/a" }, "linkedinUrl"],
    ["LinkedIn linkedin.com.evil", { linkedinUrl: "https://linkedin.com.evil/in/a" }, "linkedinUrl"],
    ["LinkedIn user:pass@", { linkedinUrl: "https://u:p@linkedin.com/in/a" }, "linkedinUrl"],
    ["LinkedIn avec port", { linkedinUrl: "https://www.linkedin.com:8443/in/a" }, "linkedinUrl"],
    ["LinkedIn javascript:", { linkedinUrl: "javascript:alert(1)//linkedin.com" }, "linkedinUrl"],
    ["photoUrl https externe (R-59 : /uploads seulement)", { photoUrl: "https://exemple.org/a.jpg" }, "photoUrl"],
    ["photoUrl http:", { photoUrl: "http://exemple.org/a.jpg" }, "photoUrl"],
    ["photoUrl /uploads avec ..", { photoUrl: "/uploads/../e2e.db" }, "photoUrl"],
    ["photoUrl /assets (hors /uploads)", { photoUrl: "/assets/a.jpg" }, "photoUrl"],
    ["photoUrl javascript:", { photoUrl: "javascript:alert(1)" }, "photoUrl"],
    ["photoUrl data:", { photoUrl: "data:image/png;base64,AAAA" }, "photoUrl"],
    ["photoUrl //", { photoUrl: "//exemple.org/a.jpg" }, "photoUrl"],
    ["photoUrl > 500", { photoUrl: `/uploads/${"a".repeat(500)}.jpg` }, "photoUrl"],
    ["firstName vide", { firstName: "" }, "firstName"],
    ["firstName > 60", { firstName: "a".repeat(61) }, "firstName"],
    ["lastName > 60", { lastName: "a".repeat(61) }, "lastName"],
    ["role > 120", { role: "r".repeat(121) }, "role"],
    ["signal 4", { signal: 4 }, "signal"],
    ["signal 0", { signal: 0 }, "signal"],
  ])("%s → 400", async (_l, extra, path) => {
    const r = await create(extra);
    expectApiError(r, 400, "VALIDATION_ERROR");
    expect(detailPaths(r)).toContain(path);
  });

  it("PATCH 200 (revalidé), DELETE 204 puis 404 ; ≤ 100 : la 101ᵉ → 400", async () => {
    const a = (await create()).body;
    const r = await request(ctx.app).patch(`${BASE}/${a.id}`).set(auth).send({ role: "Lead", signal: 2 });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ role: "Lead", signal: 2, firstName: "Alice" });
    expectApiError(await request(ctx.app).patch(`${BASE}/${a.id}`).set(auth).send({ linkedinUrl: "https://evil.example/in/a" }), 400, "VALIDATION_ERROR");
    expect((await request(ctx.app).delete(`${BASE}/${a.id}`).set(auth)).status).toBe(204);
    expectApiError(await request(ctx.app).patch(`${BASE}/${a.id}`).set(auth).send({ role: "x" }), 404, "NOT_FOUND");
    for (let i = 0; i < 100; i++) expect((await create({ firstName: `P${i}` })).status).toBe(201);
    expectApiError(await create({ firstName: "Trop" }), 400, "VALIDATION_ERROR");
  });
});

describe("Réglage statusBar (§6 bis, fusion par champ)", () => {
  const DEFAULT = {
    availability: { enabled: true, status: "available", label: "Disponible", details: "", nextSlots: [], returnDate: null },
    battery: { enabled: true, level: 100, charging: false, text: "" },
    wifi: { enabled: true, title: "Réseau de Ressane" },
  };
  const patch = (statusBar: unknown) => request(ctx.app).patch("/api/settings").set(auth).send({ statusBar });

  it("défauts publics ; fusion par champ (une sous-clé modifiée, le reste conservé)", async () => {
    expect((await request(ctx.app).get("/api/settings")).body.statusBar).toEqual(DEFAULT);
    const r = await patch({ availability: { status: "busy", nextSlots: ["Lun. 3 nov. après-midi"], returnDate: "2026-11-15" }, battery: { level: 42, charging: true } });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.statusBar).toEqual({
      availability: { ...DEFAULT.availability, status: "busy", nextSlots: ["Lun. 3 nov. après-midi"], returnDate: "2026-11-15" },
      battery: { ...DEFAULT.battery, level: 42, charging: true },
      wifi: DEFAULT.wifi,
    });
    expect((await request(ctx.app).get("/api/settings")).body.statusBar.battery.level).toBe(42);
  });

  it.each<[string, unknown]>([
    ["status inconnu", { availability: { status: "sleeping" } }],
    ["label vide", { availability: { label: "" } }],
    ["label > 60", { availability: { label: "l".repeat(61) } }],
    ["details > 300", { availability: { details: "d".repeat(301) } }],
    ["6 créneaux", { availability: { nextSlots: Array.from({ length: 6 }, (_, i) => `Créneau ${i}`) } }],
    ["créneau > 80", { availability: { nextSlots: ["c".repeat(81)] } }],
    ["créneau vide", { availability: { nextSlots: [""] } }],
    ["returnDate invalide", { availability: { returnDate: "15/11/2026" } }],
    ["batterie 101", { battery: { level: 101 } }],
    ["batterie -1", { battery: { level: -1 } }],
    ["texte batterie > 120", { battery: { text: "t".repeat(121) } }],
    ["titre Wi-Fi vide", { wifi: { title: "" } }],
    ["titre Wi-Fi > 40", { wifi: { title: "w".repeat(41) } }],
    ["clé inconnue (R-73 .strict())", { wifi: { title: "Wi-Fi", ssid: "x" } }],
    ["clé inconnue au premier niveau", { bluetooth: { enabled: true } }],
  ])("%s → 400", async (_l, statusBar) => {
    const r = await patch(statusBar);
    expectApiError(r, 400, "VALIDATION_ERROR");
    expect(detailPaths(r).some((p) => p.startsWith("statusBar"))).toBe(true);
  });

  it("__proto__ / constructor / prototype refusés (R-73), aucune pollution", async () => {
    for (const raw of ['{"statusBar":{"__proto__":{"polluted":1}}}', '{"statusBar":{"wifi":{"constructor":{"x":1}}}}', '{"statusBar":{"prototype":{}}}']) {
      const r = await request(ctx.app).patch("/api/settings").set(auth).set("Content-Type", "application/json").send(raw);
      expectApiError(r, 400, "VALIDATION_ERROR");
    }
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it("textes rendus tels quels (texte brut, pas d'échappement côté serveur)", async () => {
    const r = await patch({ availability: { details: "<b>Freelance</b> & missions" } });
    expect(r.status).toBe(200);
    expect(r.body.statusBar.availability.details).toBe("<b>Freelance</b> & missions");
  });
});

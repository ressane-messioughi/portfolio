import request from "supertest";
import { afterEach, describe, expect, it } from "vitest";
import { ISO_RE, bearer, buildApp, expectApiError, login } from "./helpers.js";

/** Q37 (RGPD) — API v1.10 §6 terdecies : registre des traitements JSON + CSV (CONTENT §14, durées réelles). */

const IDS = ["visits", "journey", "terminal-history", "replay", "contact", "chat", "logs", "easter-egg-hits"];
const ACTIVITY_KEYS = ["dataCategories", "dataSubjects", "id", "legalBasis", "purpose", "recipients", "retention", "security", "transfersOutsideEU"];
let ctx: ReturnType<typeof buildApp>;
let auth: { Authorization: string };
afterEach(() => ctx?.cleanup());
async function setup() {
  ctx = buildApp();
  auth = bearer(await login(ctx.app));
}
const register = async () => (await request(ctx.app).get("/api/privacy/register").set(auth)).body;
const byId = (reg: any) => Object.fromEntries(reg.activities.map((a: any) => [a.id, a]));
const csv = () =>
  request(ctx.app).get("/api/privacy/register.csv").set(auth).buffer(true).parse((res, cb) => {
    const chunks: Buffer[] = [];
    res.on("data", (c: Buffer) => chunks.push(c));
    res.on("end", () => cb(null, Buffer.concat(chunks)));
  });

/** Découpe une ligne CSV (guillemets RFC 4180). */
function cells(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) {
      if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (c === '"') q = false;
      else cur += c;
    } else if (c === '"') q = true;
    else if (c === ",") { out.push(cur); cur = ""; }
    else cur += c;
  }
  out.push(cur);
  return out;
}

describe("GET /api/privacy/register — admin", () => {
  it("401 anonyme (JSON et CSV)", async () => {
    await setup();
    expectApiError(await request(ctx.app).get("/api/privacy/register"), 401, "UNAUTHORIZED");
    expectApiError(await request(ctx.app).get("/api/privacy/register.csv"), 401, "UNAUTHORIZED");
  });

  it("forme ProcessingRegister ; 8 activités CONTENT §14 ; durées par défaut réelles ; responsable des réglages", async () => {
    await setup();
    const reg = await register();
    expect(Object.keys(reg).sort()).toEqual(["activities", "controller", "generatedAt"]);
    expect(reg.generatedAt).toMatch(ISO_RE);
    expect(reg.controller).toEqual({ name: "Ressane Messioughi", contactEmail: null });
    expect(reg.activities.map((a: any) => a.id)).toEqual(IDS);
    for (const a of reg.activities) {
      expect(Object.keys(a).sort()).toEqual(ACTIVITY_KEYS);
      expect(Array.isArray(a.dataCategories)).toBe(true);
      expect(Array.isArray(a.security)).toBe(true);
      for (const k of ["purpose", "legalBasis", "dataSubjects", "retention", "recipients", "transfersOutsideEU"]) expect(typeof a[k]).toBe("string");
    }
    const a = byId(reg);
    expect(a.visits.retention).toBe("13 mois");
    expect(a.journey.retention).toBe("90 jours");
    expect(a["terminal-history"].retention).toBe("90 jours");
    expect(a.replay.retention).toBe("30 jours");
    expect(a.visits.legalBasis).toMatch(/Intérêt légitime/);
    expect(a.contact.purpose).toMatch(/Répondre aux messages/);
  });

  it("durées et responsable suivent les réglages (PATCH analytics / privacy)", async () => {
    await setup();
    const p = await request(ctx.app).patch("/api/settings").set(auth).send({
      analytics: { retentionMonths: 6, historyRetentionDays: 14, replayRetentionDays: 7 },
      privacy: { controllerName: "R. Messioughi", contactEmail: "rgpd@ressane.test" },
    });
    expect(p.status, JSON.stringify(p.body)).toBe(200);
    const reg = await register();
    expect(reg.controller).toEqual({ name: "R. Messioughi", contactEmail: "rgpd@ressane.test" });
    const a = byId(reg);
    expect(a.visits.retention).toBe("6 mois");
    expect(a.journey.retention).toBe("14 jours");
    expect(a["terminal-history"].retention).toBe("14 jours");
    expect(a.replay.retention).toBe("7 jours");
  });
});

describe("GET /api/privacy/register.csv — admin", () => {
  it("BOM, filename, une ligne par activité, tableaux joints par « ; », aucune cellule interprétable comme formule", async () => {
    await setup();
    await request(ctx.app).patch("/api/settings").set(auth).send({ privacy: { controllerName: "=HYPERLINK(\"https://evil.test\")", contactEmail: "rgpd@ressane.test" } });
    const r = await csv();
    expect(r.status).toBe(200);
    expect(r.headers["content-type"]).toMatch(/^text\/csv; charset=utf-8/i);
    expect(r.headers["content-disposition"]).toBe('attachment; filename="registre-traitements.csv"');
    const buf = r.body as Buffer;
    expect([...buf.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    const lines = buf.subarray(3).toString("utf8").split(/\r?\n/).filter(Boolean);
    expect(lines).toHaveLength(1 + IDS.length);
    const rows = lines.map(cells);
    const width = rows[0].length;
    for (const row of rows) expect(row).toHaveLength(width);
    expect(rows.slice(1).map((row) => row.find((c) => IDS.includes(c)))).toEqual(IDS);
    const text = lines.join("\n");
    const visits = byId(await register()).visits;
    expect(text, "tableaux joints par « ; »").toContain(visits.dataCategories.join(" ; "));
    for (const row of rows) for (const c of row) expect(c, `cellule « ${c.slice(0, 40)} »`).not.toMatch(/^[=+\-@\t\r]/);
    if (text.includes("HYPERLINK")) expect(text).toContain("'=HYPERLINK");
  });
});

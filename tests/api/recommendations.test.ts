import request from "supertest";
import { afterEach, describe, expect, it } from "vitest";
import { createApp } from "../../server/src/app.js";
import { loadConfig } from "../../server/src/config/env.js";
import { ALLOWED_ORIGIN, ISO_RE, baseEnv, bearer, buildApp, detailPaths, expectApiError, fakeMailer, login, type FakeMailer } from "./helpers.js";

/**
 * Q44 — API v1.11 §6 quattuordecies, recommandations (app « Notes », `/api/recommendations`) :
 * pot de miel (201 sans ligne), contrôle d'origine (Origin absent → 403, R-50), `publishConsent` obligatoire (R-51), plafond global de 50 `pending`
 * (429 + Retry-After 3600), LinkedIn strict (R-49), limiteur 3 / 24 h / IP, GET public sans `email` ni non-approuvées, modération, ordre,
 * `pending-count`, e-mail de notification échappé sans jeton (R-52), `eraseEmailOnApproval`, purge des rejets.
 */

const BASE = "/api/recommendations";
const DAY = 24 * 3600_000;
const MSG = "Merci ! Votre recommandation sera visible après validation par Ressane.";
const FULL_KEYS = ["approvedAt", "createdAt", "email", "featured", "id", "linkedinUrl", "name", "order", "rating", "relation", "role", "status", "text", "updatedAt"];
const PUBLIC_KEYS = ["approvedAt", "featured", "id", "linkedinUrl", "name", "order", "rating", "relation", "role", "text"];
const TEXT = "Ressane est un développeur rigoureux, curieux et agréable ; je le recommande sans réserve pour tout projet web.";
const SAME = { Origin: ALLOWED_ORIGIN, "Sec-Fetch-Site": "same-origin" };

type Ctx = ReturnType<typeof buildApp> & { auth: { Authorization: string }; clock: { t: number }; mailer: FakeMailer };
let ctx: Ctx;
afterEach(() => ctx?.cleanup());
async function setup(opts: Parameters<typeof buildApp>[0] = {}) {
  const clock = { t: Date.parse("2026-10-30T10:00:00Z") };
  const mailer = (opts.mailer as FakeMailer | undefined) ?? fakeMailer(true);
  const base = buildApp({ now: () => new Date(clock.t), ...opts, mailer });
  ctx = Object.assign(base, { auth: bearer(await login(base.app)), clock, mailer });
}
/** Redémarrage simulé sur la même base (purges au démarrage / tâche 24 h). */
async function restart() {
  ctx.app = createApp({ config: ctx.config, db: ctx.db, mailer: ctx.mailer, now: () => new Date(ctx.clock.t) } as never) as never;
  ctx.auth = bearer(await login(ctx.app));
}
const reco = (extra: Record<string, unknown> = {}) => ({ name: "Alice Martin", role: "Cheffe de projet, Exemple SA", relation: "manager", text: TEXT, publishConsent: true, website: "", ...extra });
const post = (body: unknown, headers: Record<string, string> = SAME) => request(ctx.app).post(BASE).set(headers).send(body as object);
const adminList = async (status = "all") => (await request(ctx.app).get(`${BASE}?status=${status}`).set(ctx.auth)).body.items as Array<Record<string, any>>;
const patch = (id: number, body: unknown) => request(ctx.app).patch(`${BASE}/${id}`).set(ctx.auth).send(body as object);
async function submitted(extra: Record<string, unknown> = {}) {
  const r = await post(reco(extra));
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  const name = (extra.name as string | undefined) ?? "Alice Martin";
  const items = (await adminList()).filter((x) => x.name === name);
  expect(items.length, `recommandation « ${name} » stockée`).toBeGreaterThan(0);
  return items.sort((x, y) => y.id - x.id)[0];
}
async function approved(extra: Record<string, unknown> = {}) {
  const r = await submitted(extra);
  const p = await patch(r.id, { status: "approved" });
  expect(p.status, JSON.stringify(p.body)).toBe(200);
  return p.body as Record<string, any>;
}

describe("POST public : envoi", () => {
  it("201 { message } ; statut pending, approvedAt null, featured false ; e-mail stocké (admin seulement)", async () => {
    await setup();
    const r = await post(reco({ email: "alice@exemple.org", linkedinUrl: "https://www.linkedin.com/in/alice" }));
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    expect(r.body).toEqual({ message: MSG });
    const [row] = await adminList();
    expect(Object.keys(row).sort()).toEqual(FULL_KEYS);
    expect(row).toMatchObject({ status: "pending", approvedAt: null, featured: false, email: "alice@exemple.org", linkedinUrl: "https://www.linkedin.com/in/alice", relation: "manager" });
    expect(row.createdAt).toMatch(ISO_RE);
  });

  it("pot de miel : website non vide → 201 identique, rien stocké, aucun e-mail", async () => {
    await setup();
    const r = await post(reco({ website: "https://spam.test" }));
    expect(r.status).toBe(201);
    expect(r.body).toEqual({ message: MSG });
    expect(await adminList()).toEqual([]);
    expect(ctx.mailer.sent).toHaveLength(0);
  });

  it("texte brut : balises conservées, caractères de contrôle retirés", async () => {
    await setup();
    await post(reco({ text: `<script>alert(1)</script>\u0000\u0007 ${TEXT}` }));
    const [row] = await adminList();
    expect(row.text).toContain("<script>alert(1)</script>");
    expect(row.text).not.toMatch(/[\u0000\u0007]/);
  });

  it("S-22 : caractères de direction (U+200E/F, U+202A–202E, U+2066–2069) retirés de name, role et text", async () => {
    await setup();
    const bidi = "\u200e\u200f\u202a\u202b\u202c\u202d\u202e\u2066\u2067\u2068\u2069";
    expect((await post(reco({ name: `Al${bidi}ice`, role: `Ch${bidi}effe`, text: `${bidi}${TEXT}` }))).status).toBe(201);
    const [row] = await adminList();
    expect(row.name).toBe("Alice");
    expect(row.role).toBe("Cheffe");
    expect(row.text).toBe(TEXT);
  });

  it("recommendations.enabled = false → 404", async () => {
    await setup();
    await request(ctx.app).patch("/api/settings").set(ctx.auth).send({ recommendations: { enabled: false } });
    expectApiError(await post(reco()), 404, "NOT_FOUND");
  });
});

describe("contrôle d'origine (R-33, R-50) → 403 FORBIDDEN_ORIGIN, rien stocké", () => {
  it.each([
    ["Origin absent", {}],
    ["Origin absent avec Sec-Fetch-Site same-origin", { "Sec-Fetch-Site": "same-origin" }],
    ["Origin étrangère", { Origin: "https://evil.test", "Sec-Fetch-Site": "same-origin" }],
    ["Sec-Fetch-Site cross-site", { Origin: ALLOWED_ORIGIN, "Sec-Fetch-Site": "cross-site" }],
  ])("%s", async (_l, headers) => {
    await setup();
    expectApiError(await post(reco(), headers as Record<string, string>), 403, "FORBIDDEN_ORIGIN");
    expect(await adminList()).toEqual([]);
  });

  it("Origin https://ressane.fr acceptée", async () => {
    await setup();
    expect((await post(reco(), { Origin: "https://ressane.fr", "Sec-Fetch-Site": "same-origin" })).status).toBe(201);
  });
});

describe("validations (400)", () => {
  const cases: Array<[string, Record<string, unknown>, string]> = [
    ["publishConsent absent", { publishConsent: undefined }, "publishConsent"],
    ["publishConsent false", { publishConsent: false }, "publishConsent"],
    ["publishConsent \"true\" (chaîne)", { publishConsent: "true" }, "publishConsent"],
    ["name 1 caractère", { name: "A" }, "name"],
    ["name > 80", { name: "n".repeat(81) }, "name"],
    ["role 1 caractère", { role: "x" }, "role"],
    ["role > 120", { role: "r".repeat(121) }, "role"],
    ["relation inconnue", { relation: "friend" }, "relation"],
    ["text < 50", { text: "Trop court." }, "text"],
    ["text > 2000", { text: "t".repeat(2001) }, "text"],
    ["email invalide", { email: "pas-un-mail" }, "email"],
    ["email > 254", { email: `${"a".repeat(250)}@x.fr` }, "email"],
    ["linkedinUrl > 300", { linkedinUrl: `https://www.linkedin.com/in/${"a".repeat(280)}` }, "linkedinUrl"],
    ["LinkedIn evillinkedin.com", { linkedinUrl: "https://evillinkedin.com/in/a" }, "linkedinUrl"],
    ["LinkedIn linkedin.com.evil", { linkedinUrl: "https://linkedin.com.evil/in/a" }, "linkedinUrl"],
    ["LinkedIn avec identifiants user@", { linkedinUrl: "https://user@www.linkedin.com/in/a" }, "linkedinUrl"],
    ["LinkedIn user:pass@", { linkedinUrl: "https://u:p@linkedin.com/in/a" }, "linkedinUrl"],
    ["LinkedIn avec port", { linkedinUrl: "https://www.linkedin.com:8443/in/a" }, "linkedinUrl"],
    ["LinkedIn en http:", { linkedinUrl: "http://www.linkedin.com/in/a" }, "linkedinUrl"],
    ["LinkedIn punycode xn--", { linkedinUrl: "https://xn--linkedn-1ya.com/in/a" }, "linkedinUrl"],
    ["note 6", { rating: 6 }, "rating"],
    ["note 0", { rating: 0 }, "rating"],
    ["note 3.5", { rating: 3.5 }, "rating"],
    ["LinkedIn sous-domaine punycode", { linkedinUrl: "https://xn--80ak6aa92e.linkedin.com/in/a" }, "linkedinUrl"],
    ["LinkedIn javascript:", { linkedinUrl: "javascript:alert(1)" }, "linkedinUrl"],
    ["LinkedIn non URL", { linkedinUrl: "linkedin.com/in/a" }, "linkedinUrl"],
  ];
  it.each(cases)("%s → 400 (%s), rien stocké", async (_l, extra, p) => {
    await setup();
    const body: Record<string, unknown> = reco(extra);
    for (const k of Object.keys(extra)) if (extra[k] === undefined) delete body[k];
    const r = await post(body);
    expectApiError(r, 400, "VALIDATION_ERROR");
    expect(detailPaths(r)).toContain(p);
    expect(await adminList()).toEqual([]);
  });

  it("LinkedIn acceptés : linkedin.com, www., fr., majuscules normalisées ; linkedinUrl null / absent", async () => {
    await setup({ rateLimits: { recommendation: { windowMs: DAY, max: 100 } } });
    for (const u of ["https://linkedin.com/in/a", "https://www.linkedin.com/in/b", "https://fr.linkedin.com/in/c", "https://WWW.LinkedIn.com/in/d"]) expect((await post(reco({ linkedinUrl: u }))).status, u).toBe(201);
    expect((await post(reco({ linkedinUrl: null }))).status).toBe(201);
    const { linkedinUrl: _x, ...noUrl } = reco() as Record<string, unknown>;
    expect((await post(noUrl)).status).toBe(201);
  });

  it("bornes acceptées : name 2/80, role 2/120, text 50/2000, 5 relations", async () => {
    await setup({ rateLimits: { recommendation: { windowMs: DAY, max: 100 } } });
    for (const extra of [
      { name: "Al", role: "QA", text: "t".repeat(50) },
      { name: "n".repeat(80), role: "r".repeat(120), text: "t".repeat(2000) },
      ...["colleague", "manager", "client", "trainer", "other"].map((relation) => ({ relation })),
    ])
      expect((await post(reco(extra))).status, JSON.stringify(extra).slice(0, 80)).toBe(201);
  });
});

describe("plafonds", () => {
  it("limiteur recommendation : 3 / 24 h / IP par défaut", () => {
    expect((loadConfig(baseEnv()).rateLimits as Record<string, unknown>).recommendation).toEqual({ windowMs: DAY, max: 3 });
  });

  it("limiteur actif : 4e envoi → 429 RATE_LIMITED", async () => {
    await setup({ rateLimits: { recommendation: { windowMs: DAY, max: 3 } } });
    for (let i = 0; i < 3; i++) expect((await post(reco({ name: `Personne ${i}` }))).status).toBe(201);
    expectApiError(await post(reco()), 429, "RATE_LIMITED");
  });

  it("plafond global : 50 pending ; la 51e → 429 + Retry-After 3600, rien stocké ; une modération libère une place", async () => {
    await setup({ rateLimits: { recommendation: { windowMs: DAY, max: 1000 } } });
    for (let i = 0; i < 50; i++) expect((await post(reco({ name: `Personne ${i}` }), { ...SAME, "X-Forwarded-For": `198.51.100.${i}` })).status, `n° ${i + 1}`).toBe(201);
    const r = await post(reco({ name: "De trop" }));
    expectApiError(r, 429, "RATE_LIMITED");
    expect(r.headers["retry-after"]).toBe("3600");
    expect((await adminList("pending")).length).toBe(50);
    const first = (await adminList("pending"))[0];
    expect((await patch(first.id, { status: "rejected" })).status).toBe(200);
    expect((await post(reco({ name: "Place libérée" }))).status).toBe(201);
  }, 30_000);
});

describe("GET public / admin", () => {
  it("anonyme : approuvées seulement, PublicRecommendation (sans email, status, createdAt) ; status ignoré", async () => {
    await setup({ rateLimits: { recommendation: { windowMs: DAY, max: 100 } } });
    await approved({ name: "Approuvée", email: "secret@exemple.org" });
    await submitted({ name: "En attente" });
    const rej = await submitted({ name: "Rejetée" });
    await patch(rej.id, { status: "rejected" });
    for (const q of ["", "?status=all", "?status=pending"]) {
      const r = await request(ctx.app).get(`${BASE}${q}`);
      expect(r.status).toBe(200);
      expect((r.body.items as any[]).map((x) => x.name), q).toEqual(["Approuvée"]);
      expect(Object.keys(r.body.items[0]).sort()).toEqual(PUBLIC_KEYS);
      expect(r.text).not.toContain("secret@exemple.org");
    }
  });

  it("tri public : featured DESC, order ASC, approvedAt DESC", async () => {
    await setup({ rateLimits: { recommendation: { windowMs: DAY, max: 100 } } });
    const a = await approved({ name: "Aa" });
    ctx.clock.t += 60_000;
    const b = await approved({ name: "Bb" });
    ctx.clock.t += 60_000;
    const c = await approved({ name: "Cc" });
    await patch(b.id, { featured: true });
    let names = ((await request(ctx.app).get(BASE)).body.items as any[]).map((x) => x.name);
    expect(names[0]).toBe("Bb");
    const o = await request(ctx.app).put(`${BASE}/order`).set(ctx.auth).send({ ids: [a.id, c.id, b.id] });
    expect(o.status, JSON.stringify(o.body)).toBe(200);
    names = ((await request(ctx.app).get(BASE)).body.items as any[]).map((x) => x.name);
    expect(names).toEqual(["Bb", "Aa", "Cc"]);
  });

  it("admin : status pending|approved|rejected|all (défaut all), objets complets ; status inconnu → 400", async () => {
    await setup({ rateLimits: { recommendation: { windowMs: DAY, max: 100 } } });
    await approved({ name: "Ok" });
    await submitted({ name: "Attente" });
    expect((await request(ctx.app).get(BASE).set(ctx.auth)).body.items.length).toBe(2);
    expect((await adminList("pending")).map((x) => x.name)).toEqual(["Attente"]);
    expect((await adminList("approved")).map((x) => x.name)).toEqual(["Ok"]);
    expect(await adminList("rejected")).toEqual([]);
    for (const x of await adminList()) expect(Object.keys(x).sort()).toEqual(FULL_KEYS);
    expect((await request(ctx.app).get(`${BASE}?status=spam`).set(ctx.auth)).status).toBe(400);
  });

  it("pending-count (admin) ; anonyme → 401", async () => {
    await setup({ rateLimits: { recommendation: { windowMs: DAY, max: 100 } } });
    expect((await request(ctx.app).get(`${BASE}/pending-count`).set(ctx.auth)).body).toEqual({ count: 0 });
    await submitted({ name: "Un" });
    await submitted({ name: "Deux" });
    await approved({ name: "Trois" });
    expect((await request(ctx.app).get(`${BASE}/pending-count`).set(ctx.auth)).body).toEqual({ count: 2 });
    expectApiError(await request(ctx.app).get(`${BASE}/pending-count`), 401, "UNAUTHORIZED");
  });
});

describe("modération (admin)", () => {
  it("approved → approvedAt = maintenant ; édition des champs ; featured ; mêmes règles de validation", async () => {
    await setup();
    const r = await submitted();
    const p = await patch(r.id, { status: "approved", name: "Alice M.", featured: true });
    expect(p.status, JSON.stringify(p.body)).toBe(200);
    expect(p.body).toMatchObject({ status: "approved", name: "Alice M.", featured: true, approvedAt: new Date(ctx.clock.t).toISOString() });
    expectApiError(await patch(r.id, { linkedinUrl: "https://evillinkedin.com/in/x" }), 400, "VALIDATION_ERROR");
    expectApiError(await patch(r.id, { text: "court" }), 400, "VALIDATION_ERROR");
    expectApiError(await patch(r.id, { status: "spam" }), 400, "VALIDATION_ERROR");
  });

  it("email : seule modification admise = null ; autre valeur → 400", async () => {
    await setup();
    const r = await submitted({ email: "alice@exemple.org" });
    expectApiError(await patch(r.id, { email: "autre@exemple.org" }), 400, "VALIDATION_ERROR");
    const p = await patch(r.id, { email: null });
    expect(p.status).toBe(200);
    expect(p.body.email).toBeNull();
  });

  it("e-mail conservé à l'approbation par défaut ; effacé si eraseEmailOnApproval", async () => {
    await setup({ rateLimits: { recommendation: { windowMs: DAY, max: 100 } } });
    expect((await approved({ name: "Garde", email: "garde@exemple.org" })).email).toBe("garde@exemple.org");
    await request(ctx.app).patch("/api/settings").set(ctx.auth).send({ recommendations: { eraseEmailOnApproval: true } });
    expect((await approved({ name: "Efface", email: "efface@exemple.org" })).email).toBeNull();
  });

  it("PUT /order : exactement les ids des approuvées ; pending inclus / incomplet / doublon → 400", async () => {
    await setup({ rateLimits: { recommendation: { windowMs: DAY, max: 100 } } });
    const a = await approved({ name: "Aa" });
    const b = await approved({ name: "Bb" });
    const p = await submitted({ name: "Pp" });
    for (const ids of [[a.id], [a.id, b.id, p.id], [a.id, a.id], [], [a.id, 999999]])
      expectApiError(await request(ctx.app).put(`${BASE}/order`).set(ctx.auth).send({ ids }), 400, "VALIDATION_ERROR");
    expect((await request(ctx.app).put(`${BASE}/order`).set(ctx.auth).send({ ids: [b.id, a.id] })).status).toBe(200);
  });

  it("DELETE 204 puis 404 ; PATCH absent 404 ; anonyme PATCH/DELETE/PUT → 401", async () => {
    await setup();
    const r = await submitted();
    expectApiError(await request(ctx.app).patch(`${BASE}/${r.id}`).send({ status: "approved" }), 401, "UNAUTHORIZED");
    expectApiError(await request(ctx.app).delete(`${BASE}/${r.id}`), 401, "UNAUTHORIZED");
    expectApiError(await request(ctx.app).put(`${BASE}/order`).send({ ids: [] }), 401, "UNAUTHORIZED");
    expect((await request(ctx.app).delete(`${BASE}/${r.id}`).set(ctx.auth)).status).toBe(204);
    expectApiError(await request(ctx.app).delete(`${BASE}/${r.id}`).set(ctx.auth), 404, "NOT_FOUND");
    expectApiError(await patch(r.id, { featured: true }), 404, "NOT_FOUND");
  });
});

describe("notification e-mail (R-52)", () => {
  it("envoyée à la soumission : nom et rôle échappés, pas le texte complet, lien Admin sans jeton", async () => {
    await setup();
    await post(reco({ name: "<b>Eve</b>", role: "<img src=x onerror=alert(1)>", email: "eve@exemple.org" }));
    expect(ctx.mailer.sent).toHaveLength(1);
    const mail = JSON.stringify(ctx.mailer.sent[0]);
    expect(mail).not.toContain("<b>Eve</b>");
    expect(mail).not.toContain("<img src=x");
    expect(mail).toMatch(/&lt;b&gt;Eve|Eve/);
    expect(mail).not.toContain(TEXT);
    expect(mail).not.toMatch(/token=|jwt|Bearer|eyJ[A-Za-z0-9_-]{10,}/);
  });

  it("notifyEmail false → aucun e-mail ; mail désactivé → 201 quand même", async () => {
    await setup();
    await request(ctx.app).patch("/api/settings").set(ctx.auth).send({ recommendations: { notifyEmail: false } });
    expect((await post(reco())).status).toBe(201);
    expect(ctx.mailer.sent).toHaveLength(0);
    ctx.cleanup();
    await setup({ mailer: fakeMailer(false) });
    expect((await post(reco())).status).toBe(201);
  });
});

describe("conservation : purge des rejetées", () => {
  it("rejected supprimées (e-mail compris) après rejectedRetentionDays ; pending et approved conservées", async () => {
    await setup({ rateLimits: { recommendation: { windowMs: DAY, max: 100 } } });
    await request(ctx.app).patch("/api/settings").set(ctx.auth).send({ recommendations: { rejectedRetentionDays: 7 } });
    const rej = await submitted({ name: "Rejet", email: "rejet@exemple.org" });
    await patch(rej.id, { status: "rejected" });
    await submitted({ name: "Attente" });
    await approved({ name: "Ok" });
    ctx.clock.t += 6 * DAY;
    await restart();
    expect((await adminList()).map((x) => x.name).sort()).toEqual(["Attente", "Ok", "Rejet"]);
    ctx.clock.t += 2 * DAY;
    await restart();
    expect((await adminList()).map((x) => x.name).sort()).toEqual(["Attente", "Ok"]);
    const raw = ctx.db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as Array<{ name: string }>;
    for (const { name } of raw) {
      const rows = JSON.stringify(ctx.db.prepare(`SELECT * FROM "${name}"`).all());
      expect(rows, `table ${name}`).not.toContain("rejet@exemple.org");
    }
  });
});

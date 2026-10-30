import request from "supertest";
import { afterEach, describe, expect, it } from "vitest";
import { ISO_RE, bearer, buildApp, detailPaths, expectApiError, fakeMailer, login } from "./helpers.js";

let ctx: ReturnType<typeof buildApp>;
afterEach(() => ctx?.cleanup());

const valid = {
  name: "Jean Visiteur",
  email: "jean@example.com",
  subject: "Demande de devis",
  message: "Bonjour, je souhaite un site vitrine.",
};

async function messages(query = "") {
  const auth = bearer(await login(ctx.app));
  return request(ctx.app).get(`/api/contact/messages${query}`).set(auth);
}

describe("POST /api/contact", () => {
  it("201 delivered=false sans SMTP (mailer désactivé), message enregistré", async () => {
    ctx = buildApp({ mailer: fakeMailer(false) });
    const res = await request(ctx.app).post("/api/contact").send(valid);
    expect(res.status).toBe(201);
    expect(res.body).toEqual({ ok: true, delivered: false });
    expect(ctx.mailer?.sent).toHaveLength(0);
    const list = await messages();
    expect(list.body.total).toBe(1);
    expect(list.body.items[0]).toMatchObject({ ...valid, delivered: false, read: false });
    expect(list.body.items[0].createdAt).toMatch(ISO_RE);
  });

  it("201 delivered=false quand aucun mailer n'est injecté et MAIL_ENABLED=false", async () => {
    ctx = buildApp({ mailer: null });
    const res = await request(ctx.app).post("/api/contact").send(valid);
    expect(res.status).toBe(201);
    expect(res.body).toEqual({ ok: true, delivered: false });
  });

  it("201 delivered=true avec mailer actif ; replyTo = visiteur ; HTML échappé", async () => {
    ctx = buildApp({ mailer: fakeMailer(true) });
    const res = await request(ctx.app)
      .post("/api/contact")
      .send({ ...valid, name: "<b>Pirate</b>", message: "<script>alert('x')</script> & co, assez long" });
    expect(res.status).toBe(201);
    expect(res.body).toEqual({ ok: true, delivered: true });
    expect(ctx.mailer?.sent).toHaveLength(1);
    const mail = ctx.mailer!.sent[0];
    expect(JSON.stringify(mail)).toContain(valid.email);
    if (typeof mail.replyTo === "string") expect(mail.replyTo).toContain(valid.email);
    if (typeof mail.subject === "string") expect(mail.subject).toBe(valid.subject);
    if (typeof mail.html === "string") {
      expect(mail.html).not.toContain("<script>");
      expect(mail.html).not.toContain("<b>Pirate</b>");
      expect(mail.html).toContain("&lt;script&gt;");
    }
    const list = await messages();
    expect(list.body.items[0].delivered).toBe(true);
  });

  it("échec SMTP → 201 delivered=false, message quand même stocké", async () => {
    const mailer = fakeMailer(true);
    mailer.fail = true;
    ctx = buildApp({ mailer });
    const res = await request(ctx.app).post("/api/contact").send(valid);
    expect(res.status).toBe(201);
    expect(res.body).toEqual({ ok: true, delivered: false });
    expect((await messages()).body.total).toBe(1);
  });

  it("pot de miel : 201 identique, rien enregistré ni envoyé", async () => {
    ctx = buildApp({ mailer: fakeMailer(true) });
    const res = await request(ctx.app).post("/api/contact").send({ ...valid, website: "http://spam.example" });
    expect(res.status).toBe(201);
    expect(res.body).toEqual({ ok: true, delivered: false });
    expect(ctx.mailer?.sent).toHaveLength(0);
    expect((await messages()).body.total).toBe(0);
  });

  it("website vide (ou espaces) n'est pas considéré comme un bot", async () => {
    ctx = buildApp();
    await request(ctx.app).post("/api/contact").send({ ...valid, website: "   " });
    expect((await messages()).body.total).toBe(1);
  });

  it.each([
    [{ name: "a".repeat(101) }, "name"],
    [{ email: "pas-un-mail" }, "email"],
    [{ email: undefined }, "email"],
    [{ subject: "a" }, "subject"],
    [{ subject: "a".repeat(101) }, "subject"],
    [{ subject: "   a   " }, "subject"], // trim avant validation
    [{ message: "court" }, "message"],
    [{ message: "a".repeat(2001) }, "message"],
  ])("400 VALIDATION_ERROR %j → %s", async (patch, path) => {
    ctx = buildApp();
    const res = await request(ctx.app).post("/api/contact").send({ ...valid, ...patch });
    expectApiError(res, 400, "VALIDATION_ERROR");
    expect(detailPaths(res)).toContain(path);
  });

  it("messages d'erreur FR du contrat v1.2", async () => {
    ctx = buildApp();
    const res = await request(ctx.app).post("/api/contact").send({ subject: "a", email: "x", message: "court" });
    expectApiError(res, 400, "VALIDATION_ERROR");
    const byPath = Object.fromEntries(
      res.body.error.details.map((d: { path: string; message: string }) => [d.path, d.message]),
    );
    expect(byPath.subject).toBe("Le sujet doit contenir au moins 2 caractères.");
    expect(byPath.email).toBe("L'e-mail n'est pas valide.");
    expect(byPath.message).toBe("Le message doit contenir au moins 10 caractères.");
    const missing = await request(ctx.app).post("/api/contact").send({ subject: "Sujet", message: "assez long message" });
    expect(missing.body.error.details.find((d: { path: string }) => d.path === "email")?.message).toBe(
      "L'e-mail est obligatoire.",
    );
  });

  it("name facultatif : absent ou \"\" → null ; bornes 2/100 et 10/2000 acceptées", async () => {
    ctx = buildApp();
    const { name: _omit, ...noName } = valid;
    expect((await request(ctx.app).post("/api/contact").send(noName)).status).toBe(201);
    expect((await request(ctx.app).post("/api/contact").send({ ...noName, name: "" })).status).toBe(201);
    expect(
      (await request(ctx.app).post("/api/contact").send({ ...noName, subject: "ab", message: "a".repeat(2000) })).status,
    ).toBe(201);
    expect((await request(ctx.app).post("/api/contact").send({ ...noName, subject: "a".repeat(100), message: "a".repeat(10) })).status).toBe(201);
    const list = await messages();
    expect(list.body.total).toBe(4);
    expect(list.body.items.every((m: { name: string | null }) => m.name === null)).toBe(true);
  });

  it("validation avant pot de miel : invalide + website → 400", async () => {
    ctx = buildApp();
    const res = await request(ctx.app).post("/api/contact").send({ website: "x" });
    expectApiError(res, 400, "VALIDATION_ERROR");
  });

  it("429 RATE_LIMITED au-delà de la limite contact", async () => {
    ctx = buildApp({ rateLimits: { contact: { windowMs: 60_000, max: 2 } } });
    expect((await request(ctx.app).post("/api/contact").send(valid)).status).toBe(201);
    expect((await request(ctx.app).post("/api/contact").send(valid)).status).toBe(201);
    const res = await request(ctx.app).post("/api/contact").send(valid);
    expectApiError(res, 429, "RATE_LIMITED");
    expect(res.headers["retry-after"]).toBeDefined();
  });
});

describe("Admin : /api/contact/messages", () => {
  it("liste paginée createdAt DESC, unread, PATCH read, DELETE", async () => {
    ctx = buildApp();
    for (const s of ["Premier sujet", "Deuxième sujet", "Troisième sujet"]) {
      await request(ctx.app).post("/api/contact").send({ ...valid, subject: s });
      await new Promise((r) => setTimeout(r, 5));
    }
    const auth = bearer(await login(ctx.app));
    const list = await request(ctx.app).get("/api/contact/messages").set(auth);
    expect(list.body).toMatchObject({ page: 1, limit: 20, total: 3, totalPages: 1 });
    expect(list.body.items.map((m: { subject: string }) => m.subject)).toEqual([
      "Troisième sujet",
      "Deuxième sujet",
      "Premier sujet",
    ]);
    const id = list.body.items[0].id;

    const patched = await request(ctx.app).patch(`/api/contact/messages/${id}`).set(auth).send({ read: true });
    expect(patched.status).toBe(200);
    expect(patched.body).toMatchObject({ id, read: true });

    const unread = await request(ctx.app).get("/api/contact/messages?unread=true").set(auth);
    expect(unread.body.total).toBe(2);
    expect(unread.body.items.every((m: { read: boolean }) => !m.read)).toBe(true);

    const page2 = await request(ctx.app).get("/api/contact/messages?limit=2&page=2").set(auth);
    expect(page2.body).toMatchObject({ page: 2, limit: 2, total: 3, totalPages: 2 });
    expect(page2.body.items).toHaveLength(1);

    expectApiError(await request(ctx.app).get("/api/contact/messages?limit=101").set(auth), 400, "VALIDATION_ERROR");
    expectApiError(await request(ctx.app).patch(`/api/contact/messages/${id}`).set(auth).send({}), 400, "VALIDATION_ERROR");
    expectApiError(await request(ctx.app).patch(`/api/contact/messages/${id}`).set(auth).send({ read: "oui" }), 400, "VALIDATION_ERROR");
    expectApiError(await request(ctx.app).patch("/api/contact/messages/9999").set(auth).send({ read: true }), 404, "NOT_FOUND");

    const del = await request(ctx.app).delete(`/api/contact/messages/${id}`).set(auth);
    expect(del.status).toBe(204);
    expectApiError(await request(ctx.app).delete(`/api/contact/messages/${id}`).set(auth), 404, "NOT_FOUND");
    expectApiError(await request(ctx.app).delete("/api/contact/messages/x").set(auth), 400, "VALIDATION_ERROR");
  });
});

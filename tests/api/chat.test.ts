import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { NOTIFY_INTERVAL_MS } from "../../server/src/services/chat.service.js";
import { ALLOWED_ORIGIN, ISO_RE, bearer, buildApp, detailPaths, expectApiError, fakeMailer, login } from "./helpers.js";

/**
 * API v1.4.1 §6 ter — Chat (polling HTTP, id de conversation = UUID serveur).
 */

/** Clés de config.rateLimits (API v1.4.1). */
const KEYS = { start: "chatStart", message: "chatMessage", poll: "chatPoll" } as const;
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const UNKNOWN = () => randomUUID();

type Ctx = ReturnType<typeof buildApp>;
let ctx: Ctx;
let auth: { Authorization: string };
afterEach(() => ctx?.cleanup());

async function start(body: Record<string, unknown> = {}) {
  const res = await request(ctx.app).post("/api/chat/conversations").send(body);
  return res;
}
async function startOk(body: Record<string, unknown> = {}) {
  const res = await start(body);
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return { id: res.body.conversation.id as string, token: res.body.visitorToken as string, body: res.body };
}
const vGet = (id: string, token: string | null, after?: number) => {
  const r = request(ctx.app).get(`/api/chat/conversations/${id}/messages`).query(after === undefined ? {} : { after });
  return token === null ? r : r.set("X-Chat-Token", token);
};
const vPost = (id: string, token: string, text: unknown) =>
  request(ctx.app).post(`/api/chat/conversations/${id}/messages`).set("X-Chat-Token", token).send({ text });
const aPost = (id: string, text: string) => request(ctx.app).post(`/api/chat/inbox/${id}/messages`).set(auth).send({ text });
const inbox = (query: Record<string, unknown> = {}) => request(ctx.app).get("/api/chat/inbox").set(auth).query(query);
const summary = async (id: string) => (await inbox()).body.items.find((c: { id: string }) => c.id === id);
const ping = (id: string, token: string | null) => {
  const r = request(ctx.app).post(`/api/chat/conversations/${id}/ping`);
  return token === null ? r : r.set("X-Chat-Token", token);
};

describe(`Chat visiteur (v1.4)`, () => {
  beforeEach(async () => {
    ctx = buildApp();
    auth = bearer(await login(ctx.app));
  });

  it("POST conversation sans message (« Parler à Ressane ») : 201, jeton base64url, 0 message", async () => {
    const res = await start({});
    expect(res.status).toBe(201);
    expect(res.body.conversation).toMatchObject({ status: "open" });
    expect(res.body.conversation.id).toMatch(UUID_V4);
    expect(res.body.conversation.createdAt).toMatch(ISO_RE);
    expect(res.body.visitorToken).toMatch(/^[A-Za-z0-9_-]{43}$/); // 32 octets base64url
    expect(res.body.messages).toEqual([]);
  });

  it("POST conversation avec premier message, nom et e-mail ; '' → null", async () => {
    const { id, body } = await startOk({ name: "Alice", email: "alice@example.com", message: "Bonjour !" });
    expect(body.messages).toHaveLength(1);
    expect(body.messages[0]).toMatchObject({ conversationId: id, sender: "visitor", text: "Bonjour !" });
    expect(body.messages[0].createdAt).toMatch(ISO_RE);
    const s = await summary(id);
    expect(s).toMatchObject({ name: "Alice", email: "alice@example.com", status: "open", unreadCount: 1 });

    const empty = await startOk({ name: "", email: "" });
    expect(await summary(empty.id)).toMatchObject({ name: null, email: null });
  });

  it.each([
    [{ name: "a".repeat(81) }, "name"],
    [{ email: "pas-un-email" }, "email"],
    [{ email: `${"a".repeat(250)}@x.fr` }, "email"],
    [{ message: "" }, "message"],
    [{ message: "a".repeat(2001) }, "message"],
  ])("400 validation création %j", async (body, path) => {
    const res = await start(body);
    expectApiError(res, 400, "VALIDATION_ERROR");
    expect(detailPaths(res)).toContain(path);
  });

  it("message FR e-mail invalide", async () => {
    const res = await start({ email: "x" });
    expect(res.body.error.details).toContainEqual(expect.objectContaining({ path: "email", message: "L'e-mail n'est pas valide." }));
  });

  it("pot de miel : 201 factice, rien d'enregistré, pas de mail, appels suivants 404", async () => {
    ctx.cleanup();
    const mailer = fakeMailer(true);
    ctx = buildApp({ mailer });
    auth = bearer(await login(ctx.app));
    const res = await start({ message: "spam", website: "http://spam.example" });
    expect(res.status).toBe(201);
    expect(res.body).toHaveProperty("visitorToken");
    expect(res.body).toHaveProperty("conversation.id");
    expect(mailer.sent).toHaveLength(0);
    expect((await inbox()).body.total).toBe(0);
    expectApiError(await vGet(res.body.conversation.id, res.body.visitorToken), 404, "NOT_FOUND");
  });

  it("notification e-mail : création (objet, replyTo, échappé) puis au plus 1 / 15 min / conversation", async () => {
    ctx.cleanup();
    const mailer = fakeMailer(true);
    ctx = buildApp({ mailer });
    const { id, token } = await startOk({ name: "<b>Pirate</b>", email: "v@example.com", message: "<script>x</script>" });
    expect(mailer.sent).toHaveLength(1);
    const mail = mailer.sent[0] as Record<string, unknown>;
    expect(mail.subject).toBe("Nouvelle discussion sur le portfolio");
    expect(String(mail.replyTo)).toContain("v@example.com");
    if (typeof mail.html === "string") {
      expect(mail.html).not.toContain("<script>");
      expect(mail.html).not.toContain("<b>Pirate</b>");
    }
    // Messages visiteur dans les 15 min : pas de nouvel e-mail pour CETTE conversation.
    expect((await vPost(id, token, "second message")).status).toBe(201);
    expect((await vPost(id, token, "troisième")).status).toBe(201);
    expect(mailer.sent).toHaveLength(1);
    // Une réponse admin ne déclenche jamais d'e-mail.
    auth = bearer(await login(ctx.app));
    await aPost(id, "réponse");
    expect(mailer.sent).toHaveLength(1);
    // Une autre conversation a son propre compteur.
    await startOk({ message: "autre" });
    expect(mailer.sent).toHaveLength(2);
  });

  it("notification e-mail : sans premier message, le 1er message visiteur notifie (objet « Nouveau message… ») si > 15 min", async () => {
    // Fenêtre de 15 min non simulable sans horloge injectable : on vérifie seulement qu'une création sans message notifie une fois.
    ctx.cleanup();
    const mailer = fakeMailer(true);
    ctx = buildApp({ mailer });
    await startOk({});
    expect(mailer.sent).toHaveLength(1);
    expect(String((mailer.sent[0] as Record<string, unknown>).html ?? (mailer.sent[0] as Record<string, unknown>).text)).toContain(
      "Le visiteur souhaite discuter avec vous.",
    );
  });

  it("échec SMTP : journalisé, jamais renvoyé (201)", async () => {
    ctx.cleanup();
    const mailer = fakeMailer(true);
    mailer.fail = true;
    ctx = buildApp({ mailer });
    const { id, token } = await startOk({ message: "SMTP en panne" });
    expect((await vPost(id, token, "toujours en panne")).status).toBe(201);
  });

  it("jeton visiteur exigé : absent / faux / autre conversation / id inconnu → 404 (jamais 401)", async () => {
    const a = await startOk({ message: "A" });
    const b = await startOk({ message: "B" });
    expectApiError(await vGet(a.id, null), 404, "NOT_FOUND");
    expectApiError(await vGet(a.id, "faux-jeton"), 404, "NOT_FOUND");
    expectApiError(await vGet(a.id, b.token), 404, "NOT_FOUND");
    expectApiError(await vGet(UNKNOWN(), a.token), 404, "NOT_FOUND");
    expectApiError(await vGet("123", a.token), 404, "NOT_FOUND"); // :id non-UUID
    expectApiError(await vGet("../inbox", a.token), 404, "NOT_FOUND");
    expectApiError(await vPost(a.id, b.token, "intrus"), 404, "NOT_FOUND");
    // Un jeton admin ne remplace pas le jeton visiteur.
    expectApiError(await request(ctx.app).get(`/api/chat/conversations/${a.id}/messages`).set(auth), 404, "NOT_FOUND");
  });

  it("polling after : messages des deux côtés, id croissants, curseur", async () => {
    const { id, token, body } = await startOk({ message: "m1" });
    const m1 = body.messages[0].id as number;
    const m2 = await vPost(id, token, "m2");
    expect(m2.status).toBe(201);
    expect(m2.body).toMatchObject({ conversationId: id, sender: "visitor", text: "m2" });
    const r = await aPost(id, "réponse admin");
    expect(r.status).toBe(201);
    expect(r.body.sender).toBe("admin");

    const all = await vGet(id, token);
    expect(all.status).toBe(200);
    expect(all.body.status).toBe("open");
    expect(all.body.messages.map((m: { text: string }) => m.text)).toEqual(["m1", "m2", "réponse admin"]);
    const ids = all.body.messages.map((m: { id: number }) => m.id);
    expect([...ids].sort((x, y) => x - y)).toEqual(ids);

    const after = await vGet(id, token, m1);
    expect(after.body.messages.map((m: { text: string }) => m.text)).toEqual(["m2", "réponse admin"]);
    const none = await vGet(id, token, ids[2]);
    expect(none.body.messages).toEqual([]);
    expectApiError(await vGet(id, token, -1), 400, "VALIDATION_ERROR");
  });

  it("100 messages max par appel", async () => {
    const { id, token } = await startOk({});
    for (let i = 0; i < 105; i++) expect((await aPost(id, `n${i}`)).status).toBe(201);
    const first = await vGet(id, token);
    expect(first.body.messages).toHaveLength(100);
    const last = first.body.messages[99].id;
    const rest = await vGet(id, token, last);
    expect(rest.body.messages).toHaveLength(5);
  });

  it("texte brut conservé tel quel (pas d'interprétation)", async () => {
    const { id, token } = await startOk({});
    const res = await vPost(id, token, "<img src=x onerror=alert(1)> **gras**");
    expect(res.body.text).toBe("<img src=x onerror=alert(1)> **gras**");
  });

  it.each([
    ["", "Le message ne peut pas être vide."],
    ["a".repeat(2001), "Le message ne doit pas dépasser 2000 caractères."],
  ])("400 message visiteur invalide", async (text, message) => {
    const { id, token } = await startOk({});
    const res = await vPost(id, token, text);
    expectApiError(res, 400, "VALIDATION_ERROR");
    expect(res.body.error.details).toContainEqual(expect.objectContaining({ path: "text", message }));
  });

  it("CORS : X-Chat-Token autorisé en préflight", async () => {
    const res = await request(ctx.app)
      .options("/api/chat/conversations/1/messages")
      .set("Origin", ALLOWED_ORIGIN)
      .set("Access-Control-Request-Method", "POST")
      .set("Access-Control-Request-Headers", "content-type,x-chat-token");
    expect(res.status).toBeLessThan(300);
    expect(String(res.headers["access-control-allow-headers"]).toLowerCase()).toContain("x-chat-token");
  });
});

describe(`Chat admin (v1.4)`, () => {
  beforeEach(async () => {
    ctx = buildApp();
    auth = bearer(await login(ctx.app));
  });

  it("401 sans jeton admin sur toutes les routes inbox", async () => {
    const { id } = await startOk({ message: "x" });
    const anon = request(ctx.app);
    expectApiError(await anon.get("/api/chat/inbox"), 401, "UNAUTHORIZED");
    expectApiError(await anon.get(`/api/chat/inbox/${id}`), 401, "UNAUTHORIZED");
    expectApiError(await anon.post(`/api/chat/inbox/${id}/messages`).send({ text: "x" }), 401, "UNAUTHORIZED");
    expectApiError(await anon.patch(`/api/chat/inbox/${id}`).send({ read: true }), 401, "UNAUTHORIZED");
    expectApiError(await anon.delete(`/api/chat/inbox/${id}`), 401, "UNAUTHORIZED");
  });

  it("inbox : résumé, unreadTotal, aperçu 120 caractères, non-lus d'abord", async () => {
    const lu = await startOk({ message: "déjà lu" });
    await request(ctx.app).patch(`/api/chat/inbox/${lu.id}`).set(auth).send({ read: true });
    const nonLu = await startOk({ name: "Bob", message: "a".repeat(300) });
    await vPost(nonLu.id, nonLu.token, "b".repeat(200));
    // La conversation lue reçoit ensuite une réponse admin (lastMessageAt plus récent) : elle reste après les non-lus.
    await aPost(lu.id, "réponse");

    const res = await inbox();
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ page: 1, total: 2, unreadTotal: 2 });
    expect(res.body.items.map((c: { id: string }) => c.id)).toEqual([nonLu.id, lu.id]);
    const s = res.body.items[0];
    expect(s).toMatchObject({ name: "Bob", status: "open", unreadCount: 2, lastMessageSender: "visitor", lastMessagePreview: "b".repeat(120) });
    expect(s.lastMessageAt).toMatch(ISO_RE);
    expect(typeof s.visitorOnline).toBe("boolean");
    expect(res.body.items[1]).toMatchObject({ unreadCount: 0, lastMessageSender: "admin", lastMessagePreview: "réponse" });
  });

  it("conversation sans message : lastMessageAt = createdAt, aperçu null", async () => {
    const { id } = await startOk({});
    const s = await summary(id);
    expect(s.lastMessageAt).toBe(s.createdAt);
    expect(s).toMatchObject({ lastMessagePreview: null, lastMessageSender: null, unreadCount: 0 });
  });

  it("présence : ping 204 → visitorOnline ; le polling GET ne compte pas comme présence", async () => {
    const { id, token } = await startOk({});
    await vGet(id, token);
    expect(await summary(id)).toMatchObject({ visitorLastSeenAt: null, visitorOnline: false });
    const p = await ping(id, token);
    expect(p.status).toBe(204);
    expect(p.text).toBe("");
    const s = await summary(id);
    expect(s.visitorLastSeenAt).toMatch(ISO_RE);
    expect(s.visitorOnline).toBe(true);
  });

  it("ping : jeton absent / faux / autre conversation / :id non-UUID → 404", async () => {
    const a = await startOk({});
    const b = await startOk({});
    expectApiError(await ping(a.id, null), 404, "NOT_FOUND");
    expectApiError(await ping(a.id, "faux"), 404, "NOT_FOUND");
    expectApiError(await ping(a.id, b.token), 404, "NOT_FOUND");
    expectApiError(await ping("pas-un-uuid", a.token), 404, "NOT_FOUND");
    expect((await summary(a.id)).visitorLastSeenAt).toBeNull();
  });

  it("détail GET /inbox/:id ne marque pas lu ; after ; 404", async () => {
    const { id, body } = await startOk({ message: "m1" });
    const d = await request(ctx.app).get(`/api/chat/inbox/${id}`).set(auth);
    expect(d.status).toBe(200);
    expect(d.body.conversation).toMatchObject({ id, unreadCount: 1 });
    expect(d.body.messages).toHaveLength(1);
    const after = await request(ctx.app).get(`/api/chat/inbox/${id}`).set(auth).query({ after: body.messages[0].id });
    expect(after.body.messages).toEqual([]);
    expect((await summary(id)).unreadCount).toBe(1);
    expectApiError(await request(ctx.app).get(`/api/chat/inbox/${UNKNOWN()}`).set(auth), 404, "NOT_FOUND");
  });

  it("réponse admin : 201 sender admin, marque lu ; validation 1..2000 ; 404", async () => {
    const { id } = await startOk({ message: "question" });
    const r = await aPost(id, "a".repeat(2000));
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ conversationId: id, sender: "admin" });
    expect((await summary(id)).unreadCount).toBe(0);
    expectApiError(await aPost(id, ""), 400, "VALIDATION_ERROR");
    expectApiError(await aPost(id, "a".repeat(2001)), 400, "VALIDATION_ERROR");
    expectApiError(await aPost(UNKNOWN(), "x"), 404, "NOT_FOUND");
    expectApiError(await aPost("42", "x"), 404, "NOT_FOUND");
  });

  it("PATCH read:true → 0 non-lu ; fermer → 409 des deux côtés ; rouvrir", async () => {
    const { id, token } = await startOk({ message: "m" });
    const read = await request(ctx.app).patch(`/api/chat/inbox/${id}`).set(auth).send({ read: true });
    expect(read.status).toBe(200);
    expect(read.body).toMatchObject({ id, unreadCount: 0 });
    expect((await inbox()).body.unreadTotal).toBe(0);

    const closed = await request(ctx.app).patch(`/api/chat/inbox/${id}`).set(auth).send({ status: "closed" });
    expect(closed.body.status).toBe("closed");
    expect((await vGet(id, token)).body.status).toBe("closed");
    const v = await vPost(id, token, "encore là ?");
    expectApiError(v, 409, "CONVERSATION_CLOSED");
    expect(v.body.error.message).toBe("Cette discussion est terminée.");
    expectApiError(await aPost(id, "réponse"), 409, "CONVERSATION_CLOSED");

    expect((await inbox({ status: "closed" })).body.items.map((c: { id: string }) => c.id)).toEqual([id]);
    expect((await inbox({ status: "open" })).body.items).toEqual([]);

    await request(ctx.app).patch(`/api/chat/inbox/${id}`).set(auth).send({ status: "open" });
    expect((await vPost(id, token, "merci")).status).toBe(201);
  });

  it("PATCH invalide : {} / statut inconnu / read:false → 400 ; id inconnu → 404", async () => {
    const { id } = await startOk({});
    const patch = (body: object) => request(ctx.app).patch(`/api/chat/inbox/${id}`).set(auth).send(body);
    expectApiError(await patch({}), 400, "VALIDATION_ERROR");
    expectApiError(await patch({ status: "archived" }), 400, "VALIDATION_ERROR");
    expectApiError(await patch({ read: false }), 400, "VALIDATION_ERROR");
    expectApiError(await request(ctx.app).patch(`/api/chat/inbox/${UNKNOWN()}`).set(auth).send({ read: true }), 404, "NOT_FOUND");
  });

  it("DELETE : 204 puis 404 côté admin et visiteur", async () => {
    const { id, token } = await startOk({ message: "à supprimer" });
    expect((await request(ctx.app).delete(`/api/chat/inbox/${id}`).set(auth)).status).toBe(204);
    expectApiError(await request(ctx.app).get(`/api/chat/inbox/${id}`).set(auth), 404, "NOT_FOUND");
    expectApiError(await vGet(id, token), 404, "NOT_FOUND");
    expectApiError(await request(ctx.app).delete(`/api/chat/inbox/${id}`).set(auth), 404, "NOT_FOUND");
  });
});

describe(`Chat : limites de débit (v1.4)`, () => {
  const tight = (max: number) => ({ windowMs: 60_000, max });

  it("création : 429 au-delà de chatStart", async () => {
    ctx = buildApp({ rateLimits: { [KEYS.start]: tight(2) } });
    expect((await start({})).status).toBe(201);
    expect((await start({})).status).toBe(201);
    expectApiError(await start({}), 429, "RATE_LIMITED");
  });

  it("messages visiteur : chatMessage par IP, toutes conversations confondues", async () => {
    ctx = buildApp({ rateLimits: { [KEYS.message]: tight(2) } });
    const a = await startOk({});
    const b = await startOk({});
    expect((await vPost(a.id, a.token, "1")).status).toBe(201);
    expect((await vPost(b.id, b.token, "1")).status).toBe(201);
    expectApiError(await vPost(a.id, a.token, "2"), 429, "RATE_LIMITED");
  });

  it("lectures + ping + inbox exclus du limiteur global, soumis à chatPoll", async () => {
    ctx = buildApp({ rateLimits: { global: tight(3), [KEYS.poll]: tight(6) } });
    auth = bearer(await login(ctx.app));
    const { id, token } = await startOk({});
    for (let i = 0; i < 4; i++) expect((await vGet(id, token)).status).toBe(200);
    expect((await ping(id, token)).status).toBe(204);
    expect((await inbox()).status).toBe(200);
    expectApiError(await vGet(id, token), 429, "RATE_LIMITED");
    expectApiError(await ping(id, token), 429, "RATE_LIMITED");
  });
});


/** Horloge injectée via createApp({ now }) : pilote horodatages, fenêtre de notification et présence. */
describe("Chat : fenêtres temporelles (horloge injectée)", () => {
  const T0 = Date.parse("2026-10-26T10:00:00.000Z");
  let t = T0;
  const now = () => new Date(t);
  const at = (ms: number) => {
    t = T0 + ms;
  };
  beforeEach(() => at(0));

  it("NOTIFY_INTERVAL_MS = 15 min (contrat)", () => {
    expect(NOTIFY_INTERVAL_MS).toBe(15 * 60_000);
  });

  it("notification : 1 à la création, rien à +14 min, 2e e-mail « Nouveau message… » à +16 min", async () => {
    const mailer = fakeMailer(true);
    ctx = buildApp({ mailer, now });
    const { id, token, body } = await startOk({ message: "bonjour" });
    expect(body.conversation.createdAt).toBe(new Date(T0).toISOString()); // horodatage piloté par now()
    expect(mailer.sent).toHaveLength(1);
    expect((mailer.sent[0] as Record<string, unknown>).subject).toBe("Nouvelle discussion sur le portfolio");
    at(14 * 60_000);
    expect((await vPost(id, token, "toujours là ?")).status).toBe(201);
    expect(mailer.sent).toHaveLength(1);
    at(16 * 60_000);
    expect((await vPost(id, token, "relance")).status).toBe(201);
    expect(mailer.sent).toHaveLength(2);
    expect((mailer.sent[1] as Record<string, unknown>).subject).toBe("Nouveau message sur le chat du portfolio");
    // La fenêtre repart du dernier e-mail envoyé.
    at(26 * 60_000);
    await vPost(id, token, "encore");
    expect(mailer.sent).toHaveLength(2);
    at(16 * 60_000 + NOTIFY_INTERVAL_MS + 1000);
    await vPost(id, token, "et encore");
    expect(mailer.sent).toHaveLength(3);
  });

  it("création sans message puis 1er message visiteur à +16 min → 2e e-mail", async () => {
    const mailer = fakeMailer(true);
    ctx = buildApp({ mailer, now });
    const { id, token } = await startOk({});
    expect(mailer.sent).toHaveLength(1);
    at(16 * 60_000);
    await vPost(id, token, "me voilà");
    expect(mailer.sent).toHaveLength(2);
  });

  it("présence : en ligne à +29 s après le ping, hors ligne à +31 s ; lastMessageAt suit l'horloge", async () => {
    ctx = buildApp({ now });
    auth = bearer(await login(ctx.app));
    const { id, token } = await startOk({});
    expect((await ping(id, token)).status).toBe(204);
    expect((await summary(id)).visitorLastSeenAt).toBe(new Date(T0).toISOString());
    at(29_000);
    expect((await summary(id)).visitorOnline).toBe(true);
    at(31_000);
    expect((await summary(id)).visitorOnline).toBe(false);
    at(60_000);
    await vPost(id, token, "msg");
    expect((await summary(id)).lastMessageAt).toBe(new Date(T0 + 60_000).toISOString());
  });
});

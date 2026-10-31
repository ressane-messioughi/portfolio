import request from "supertest";
import { afterEach, describe, expect, it } from "vitest";
import { bearer, buildApp, expectApiError, login } from "./helpers.js";

// v1.13 — Calendrier (créneaux réservables) et préférences des notifications push.
let ctx: ReturnType<typeof buildApp>;
afterEach(() => ctx?.cleanup());

const inDays = (d: number, h = 10) => {
  const t = new Date(Date.now() + d * 86_400_000);
  t.setUTCHours(h, 0, 0, 0);
  return t.toISOString();
};

describe("/api/calendar (v1.13)", () => {
  it("admin crée des créneaux répétés ; public : libres seulement ; réservation unique ; libération", async () => {
    ctx = buildApp();
    const auth = bearer(await login(ctx.app));
    expect((await request(ctx.app).post("/api/calendar/items").send({ startsAt: inDays(1), endsAt: inDays(1, 11) })).status).toBe(401);
    const created = await request(ctx.app)
      .post("/api/calendar/items")
      .set(auth)
      .send({ startsAt: inDays(1), endsAt: inDays(1, 11), title: "Appel", repeatWeeks: 2 });
    expect(created.status).toBe(201);
    expect(created.body.items).toHaveLength(3);
    await request(ctx.app).post("/api/calendar/items").set(auth).send({ kind: "event", startsAt: inDays(2), endsAt: inDays(2, 12), title: "Privé" });
    expectApiError(
      await request(ctx.app).post("/api/calendar/items").set(auth).send({ startsAt: inDays(1, 11), endsAt: inDays(1, 10) }),
      400,
      "VALIDATION_ERROR",
    );

    const open = (await request(ctx.app).get("/api/calendar/slots")).body.items;
    expect(open).toHaveLength(3);
    expect(JSON.stringify(open)).not.toContain("Privé");

    const id = open[0].id;
    const origin = { Origin: "http://localhost:5173" };
    const body = { name: "Alice", email: "alice@example.com", message: "Bonjour" };
    expect((await request(ctx.app).post(`/api/calendar/slots/${id}/book`).set(origin).send(body)).status).toBe(201);
    expectApiError(await request(ctx.app).post(`/api/calendar/slots/${id}/book`).set(origin).send(body), 409, "SLOT_TAKEN");
    expect((await request(ctx.app).get("/api/calendar/slots")).body.items).toHaveLength(2);

    const items = (await request(ctx.app).get("/api/calendar/items").set(auth)).body.items;
    expect(items.find((i: { id: number }) => i.id === id).booking).toMatchObject({ name: "Alice", email: "alice@example.com" });
    expect((await request(ctx.app).post(`/api/calendar/items/${id}/release`).set(auth)).body.booking).toBeNull();
    expect((await request(ctx.app).delete(`/api/calendar/items/${id}`).set(auth)).status).toBe(204);
    expect((await request(ctx.app).delete(`/api/calendar/items/${id}`).set(auth)).status).toBe(404);
  });

  it("préférences push : tout activé par défaut, modifiable, clés inconnues refusées ; événement CV public", async () => {
    ctx = buildApp();
    const auth = bearer(await login(ctx.app));
    const prefs = (await request(ctx.app).get("/api/push/preferences").set(auth)).body;
    expect(Object.values(prefs).every(Boolean)).toBe(true);
    const next = await request(ctx.app).put("/api/push/preferences").set(auth).send({ visit: false });
    expect(next.body).toMatchObject({ visit: false, cv: true });
    expectApiError(await request(ctx.app).put("/api/push/preferences").set(auth).send({ hack: true }), 400, "VALIDATION_ERROR");
    expect((await request(ctx.app).post("/api/push/events/cv")).status).toBe(204);
  });
});

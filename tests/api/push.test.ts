import request from "supertest";
import webpush from "web-push";
import { afterEach, describe, expect, it } from "vitest";
import { bearer, buildApp, expectApiError, login } from "./helpers.js";

// v1.13 — notifications push de l'admin.
let ctx: ReturnType<typeof buildApp>;
afterEach(() => ctx?.cleanup());

const sub = (endpoint = "https://fcm.googleapis.com/fcm/send/abc123") => ({
  endpoint,
  keys: { p256dh: "BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM", auth: "tBHItJI5svbpez7KI4CCXg" },
  label: "Mac de test",
});

describe("/api/push (v1.13)", () => {
  it("admin seulement ; sans clés VAPID : désactivé", async () => {
    ctx = buildApp();
    expect((await request(ctx.app).get("/api/push/config")).status).toBe(401);
    const auth = bearer(await login(ctx.app));
    const r = await request(ctx.app).get("/api/push/config").set(auth);
    expect(r.body).toEqual({ enabled: false, publicKey: null });
  });

  it("clés VAPID : clé publique exposée ; abonnement (hôtes de push seulement), liste, mise à jour, suppression", async () => {
    const keys = webpush.generateVAPIDKeys();
    ctx = buildApp({ env: { VAPID_PUBLIC_KEY: keys.publicKey, VAPID_PRIVATE_KEY: keys.privateKey } });
    const auth = bearer(await login(ctx.app));
    expect((await request(ctx.app).get("/api/push/config").set(auth)).body).toEqual({ enabled: true, publicKey: keys.publicKey });
    for (const bad of ["http://fcm.googleapis.com/x", "https://evil.example.com/x", "https://fcm.googleapis.com.evil.com/x", "https://127.0.0.1/x"]) {
      expectApiError(await request(ctx.app).post("/api/push/subscriptions").set(auth).send(sub(bad)), 400, "VALIDATION_ERROR");
    }
    const created = await request(ctx.app).post("/api/push/subscriptions").set(auth).send(sub());
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ label: "Mac de test", endpointHost: "fcm.googleapis.com" });
    expect(JSON.stringify(created.body)).not.toContain("abc123");
    await request(ctx.app).post("/api/push/subscriptions").set(auth).send({ ...sub(), label: "Renommé" });
    const list = (await request(ctx.app).get("/api/push/subscriptions").set(auth)).body.items;
    expect(list).toHaveLength(1);
    expect(list[0].label).toBe("Renommé");
    expect((await request(ctx.app).delete(`/api/push/subscriptions/${list[0].id}`).set(auth)).status).toBe(204);
    expect((await request(ctx.app).delete(`/api/push/subscriptions/${list[0].id}`).set(auth)).status).toBe(404);
  });
});

import { Router, type RequestHandler } from "express";
import { validate } from "../middlewares/validate.js";
import { idParams, type IdParams } from "../schemas/common.js";
import { prefsBody, subscribeBody, unsubscribeBody, type PrefsInput, type SubscribeInput } from "../schemas/push.js";
import type { PushService } from "../services/push.service.js";
import { notFoundError } from "../utils/HttpError.js";

/** v1.13 — notifications push de l'admin (toutes les routes : session admin). */
export function pushRouter(deps: {
  push: PushService;
  requireAdmin: RequestHandler;
  optionalAuth: RequestHandler;
  eventLimiter: RequestHandler;
}): Router {
  const { push, requireAdmin, optionalAuth, eventLimiter } = deps;
  const router = Router();

  // Public : téléchargement du CV (bouton, app CV, terminal). L'admin connecté ne se notifie pas lui-même.
  router.post("/events/cv", eventLimiter, optionalAuth, (req, res) => {
    if (!req.admin) void push.notify({ title: "CV téléchargé", body: "Un visiteur vient de télécharger votre CV.", url: "/#/admin/visites", event: "cv" });
    res.status(204).end();
  });

  router.use(requireAdmin);

  router.get("/preferences", (_req, res) => {
    res.json(push.prefs());
  });

  router.put("/preferences", validate({ body: prefsBody }), (req, res) => {
    res.json(push.setPrefs(req.body as PrefsInput));
  });

  router.get("/config", (_req, res) => {
    res.json({ enabled: push.enabled, publicKey: push.enabled ? push.publicKey : null });
  });

  router.get("/subscriptions", (_req, res) => {
    res.json({ items: push.list() });
  });

  router.post("/subscriptions", validate({ body: subscribeBody }), (req, res) => {
    res.status(201).json(push.subscribe(req.body as SubscribeInput));
  });

  router.post("/unsubscribe", validate({ body: unsubscribeBody }), (req, res) => {
    push.unsubscribe((req.body as { endpoint: string }).endpoint);
    res.status(204).end();
  });

  router.delete("/subscriptions/:id", validate({ params: idParams }), (req, res) => {
    if (!push.remove((req.validatedParams as IdParams).id)) throw notFoundError("Appareil introuvable.");
    res.status(204).end();
  });

  router.post("/test", async (_req, res) => {
    const result = await push.notify({
      title: "RM-OSX · Test",
      body: "Les notifications fonctionnent sur cet appareil.",
      url: "/#/admin/notifications",
    });
    res.json(result);
  });

  return router;
}

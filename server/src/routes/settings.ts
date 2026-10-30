import { Router, type RequestHandler } from "express";
import { validate } from "../middlewares/validate.js";
import { updateSettingsBody, type UpdateSettingsInput } from "../schemas/settings.js";
import type { SettingsService } from "../services/settings.service.js";

/** API v1.3 / v1.5 / v1.6 §6 bis — apparence et bureau configurables. */
export function settingsRouter(deps: { settings: SettingsService; requireAdmin: RequestHandler }): Router {
  const { settings, requireAdmin } = deps;
  const router = Router();

  router.get("/", (_req, res) => {
    res.json(settings.get());
  });

  router.patch("/", requireAdmin, validate({ body: updateSettingsBody }), (req, res) => {
    res.json(settings.update(req.body as UpdateSettingsInput));
  });

  return router;
}

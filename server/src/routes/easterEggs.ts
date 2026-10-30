import { Router, type RequestHandler } from "express";
import { validate } from "../middlewares/validate.js";
import { idParams, type IdParams } from "../schemas/common.js";
import { createEggBody, eggListQuery, updateEggBody, type CreateEggInput, type EggListQuery, type UpdateEggInput } from "../schemas/easterEggs.js";
import type { EasterEggService } from "../services/easterEggs.service.js";

/** API v1.10 §6 decies — easter eggs (aucune exécution serveur). */
export function easterEggsRouter(deps: {
  eggs: EasterEggService;
  requireAdmin: RequestHandler;
  optionalAuth: RequestHandler;
  eggHitLimiter: RequestHandler;
}): Router {
  const { eggs, requireAdmin, optionalAuth, eggHitLimiter } = deps;
  const router = Router();

  router.get("/", optionalAuth, validate({ query: eggListQuery }), (req, res) => {
    if (!req.admin) {
      res.json({ items: eggs.listPublic() });
      return;
    }
    res.json({ items: eggs.listAdmin(req.validatedQuery as EggListQuery) });
  });

  router.post("/", requireAdmin, validate({ body: createEggBody }), (req, res) => {
    res.status(201).json(eggs.create(req.body as CreateEggInput));
  });

  router.patch("/:id", requireAdmin, validate({ params: idParams, body: updateEggBody }), (req, res) => {
    res.json(eggs.update((req.validatedParams as IdParams).id, req.body as UpdateEggInput));
  });

  router.delete("/:id", requireAdmin, validate({ params: idParams }), (req, res) => {
    eggs.remove((req.validatedParams as IdParams).id);
    res.status(204).end();
  });

  // Public : compteur seulement (ni IP, ni UA, ni identifiant). Jeton admin valide → 204 sans comptage.
  router.post("/:id/hits", eggHitLimiter, optionalAuth, validate({ params: idParams }), (req, res) => {
    const { id } = req.validatedParams as IdParams;
    if (req.admin) eggs.assertPublic(id);
    else eggs.recordHit(id);
    res.status(204).end();
  });

  router.delete("/:id/hits", requireAdmin, validate({ params: idParams }), (req, res) => {
    res.json(eggs.resetHits((req.validatedParams as IdParams).id));
  });

  return router;
}

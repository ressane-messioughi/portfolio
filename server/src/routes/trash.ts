import { Router, type RequestHandler } from "express";
import { validate } from "../middlewares/validate.js";
import { idParams, type IdParams } from "../schemas/common.js";
import { createTrashNodeBody, updateTrashNodeBody, type CreateTrashNodeInput, type UpdateTrashNodeInput } from "../schemas/trash.js";
import type { TrashService } from "../services/trash.service.js";

/** API v1.12 §6 quindecies — Corbeille (Finder en lecture seule pour les visiteurs). */
export function trashRouter(deps: { trash: TrashService; requireAdmin: RequestHandler; optionalAuth: RequestHandler }): Router {
  const { trash, requireAdmin, optionalAuth } = deps;
  const router = Router();

  router.get("/", optionalAuth, (req, res) => {
    res.json({ items: trash.list(Boolean(req.admin)) });
  });

  router.post("/", requireAdmin, validate({ body: createTrashNodeBody }), (req, res) => {
    res.status(201).json(trash.create(req.body as CreateTrashNodeInput));
  });

  router.patch("/:id", requireAdmin, validate({ params: idParams, body: updateTrashNodeBody }), (req, res) => {
    res.json(trash.update((req.validatedParams as IdParams).id, req.body as UpdateTrashNodeInput));
  });

  router.delete("/:id", requireAdmin, validate({ params: idParams }), (req, res) => {
    trash.remove((req.validatedParams as IdParams).id);
    res.status(204).end();
  });

  return router;
}

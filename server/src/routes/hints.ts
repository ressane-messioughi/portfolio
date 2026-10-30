import { Router, type RequestHandler } from "express";
import { validate } from "../middlewares/validate.js";
import { idParams, type IdParams } from "../schemas/common.js";
import { createHintBody, hintListQuery, updateHintBody, type CreateHintInput, type HintListQuery, type UpdateHintInput } from "../schemas/hints.js";
import type { HintService } from "../services/hints.service.js";

/** API v1.11 §6 quattuordecies — indices Fibonacci. */
export function hintsRouter(deps: { hints: HintService; requireAdmin: RequestHandler; optionalAuth: RequestHandler }): Router {
  const { hints, requireAdmin, optionalAuth } = deps;
  const router = Router();

  router.get("/", optionalAuth, validate({ query: hintListQuery }), (req, res) => {
    const { status } = req.validatedQuery as HintListQuery;
    res.json({ items: hints.list({ includeUnpublished: Boolean(req.admin) && status === "all" }) });
  });

  router.post("/", requireAdmin, validate({ body: createHintBody }), (req, res) => {
    res.status(201).json(hints.create(req.body as CreateHintInput));
  });

  router.patch("/:id", requireAdmin, validate({ params: idParams, body: updateHintBody }), (req, res) => {
    res.json(hints.update((req.validatedParams as IdParams).id, req.body as UpdateHintInput));
  });

  router.delete("/:id", requireAdmin, validate({ params: idParams }), (req, res) => {
    hints.remove((req.validatedParams as IdParams).id);
    res.status(204).end();
  });

  return router;
}

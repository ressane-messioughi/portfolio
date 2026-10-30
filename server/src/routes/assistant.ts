import { Router, type RequestHandler } from "express";
import { validate } from "../middlewares/validate.js";
import { createQaBody, qaListQuery, updateQaBody, type CreateQaInput, type QaListQuery, type UpdateQaInput } from "../schemas/assistant.js";
import { idParams, type IdParams } from "../schemas/common.js";
import { idOrderBody, type IdOrderBody } from "../schemas/places.js";
import type { AssistantService } from "../services/assistant.service.js";

/** API v1.11 §6 quattuordecies — Q&R de l'assistant (`/api/assistant/qa`). */
export function assistantRouter(deps: { assistant: AssistantService; requireAdmin: RequestHandler; optionalAuth: RequestHandler }): Router {
  const { assistant, requireAdmin, optionalAuth } = deps;
  const router = Router();

  router.get("/qa", optionalAuth, validate({ query: qaListQuery }), (req, res) => {
    const { status } = req.validatedQuery as QaListQuery;
    res.json({ items: assistant.list({ includeUnpublished: Boolean(req.admin) && status === "all" }) });
  });

  router.post("/qa", requireAdmin, validate({ body: createQaBody }), (req, res) => {
    res.status(201).json(assistant.create(req.body as CreateQaInput));
  });

  // Déclarée avant `/qa/:id`.
  router.put("/qa/order", requireAdmin, validate({ body: idOrderBody }), (req, res) => {
    res.json({ items: assistant.reorder((req.body as IdOrderBody).ids) });
  });

  router.patch("/qa/:id", requireAdmin, validate({ params: idParams, body: updateQaBody }), (req, res) => {
    res.json(assistant.update((req.validatedParams as IdParams).id, req.body as UpdateQaInput));
  });

  router.delete("/qa/:id", requireAdmin, validate({ params: idParams }), (req, res) => {
    assistant.remove((req.validatedParams as IdParams).id);
    res.status(204).end();
  });

  return router;
}

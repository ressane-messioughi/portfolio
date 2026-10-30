import { Router, type RequestHandler } from "express";
import { validate } from "../middlewares/validate.js";
import { idParams, type IdParams } from "../schemas/common.js";
import {
  createProspectBody,
  prospectListQuery,
  updateProspectBody,
  type CreateProspectInput,
  type ProspectListQuery,
  type UpdateProspectInput,
} from "../schemas/prospect.js";
import type { ProspectService } from "../services/prospect.service.js";

export function prospectsRouter(deps: { prospects: ProspectService; requireAdmin: RequestHandler }): Router {
  const { prospects } = deps;
  const router = Router();
  router.use(deps.requireAdmin);

  router.get("/", validate({ query: prospectListQuery }), (req, res) => {
    res.json(prospects.list(req.validatedQuery as ProspectListQuery));
  });

  // Déclarée avant `/:id`.
  router.get("/stats", (_req, res) => {
    res.json(prospects.stats());
  });

  router.get("/:id", validate({ params: idParams }), (req, res) => {
    res.json(prospects.get((req.validatedParams as IdParams).id));
  });

  router.post("/", validate({ body: createProspectBody }), (req, res) => {
    res.status(201).json(prospects.create(req.body as CreateProspectInput));
  });

  router.patch("/:id", validate({ params: idParams, body: updateProspectBody }), (req, res) => {
    const { id } = req.validatedParams as IdParams;
    res.json(prospects.update(id, req.body as UpdateProspectInput));
  });

  router.delete("/:id", validate({ params: idParams }), (req, res) => {
    prospects.remove((req.validatedParams as IdParams).id);
    res.status(204).end();
  });

  return router;
}

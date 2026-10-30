import { Router, type RequestHandler } from "express";
import { validate } from "../middlewares/validate.js";
import { idParams, type IdParams } from "../schemas/common.js";
import {
  createConnectionBody,
  updateConnectionBody,
  type CreateConnectionInput,
  type UpdateConnectionInput,
} from "../schemas/connections.js";
import { idOrderBody, type IdOrderBody } from "../schemas/places.js";
import type { ConnectionService } from "../services/connections.service.js";

/** API v1.12 §6 quindecies — connexions (menu Wi-Fi). */
export function connectionsRouter(deps: { connections: ConnectionService; requireAdmin: RequestHandler }): Router {
  const { connections, requireAdmin } = deps;
  const router = Router();

  router.get("/", (_req, res) => {
    res.json({ items: connections.list() });
  });

  router.post("/", requireAdmin, validate({ body: createConnectionBody }), (req, res) => {
    res.status(201).json(connections.create(req.body as CreateConnectionInput));
  });

  // Déclarée avant `/:id`.
  router.put("/order", requireAdmin, validate({ body: idOrderBody }), (req, res) => {
    res.json({ items: connections.reorder((req.body as IdOrderBody).ids) });
  });

  router.patch("/:id", requireAdmin, validate({ params: idParams, body: updateConnectionBody }), (req, res) => {
    res.json(connections.update((req.validatedParams as IdParams).id, req.body as UpdateConnectionInput));
  });

  router.delete("/:id", requireAdmin, validate({ params: idParams }), (req, res) => {
    connections.remove((req.validatedParams as IdParams).id);
    res.status(204).end();
  });

  return router;
}

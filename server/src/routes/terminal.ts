import { Router, type RequestHandler } from "express";
import { validate } from "../middlewares/validate.js";
import { idParams, type IdParams } from "../schemas/common.js";
import {
  createTerminalCommandBody,
  terminalListQuery,
  terminalOrderBody,
  updateTerminalCommandBody,
  type CreateTerminalCommandInput,
  type TerminalListQuery,
  type TerminalOrderBody,
  type UpdateTerminalCommandInput,
} from "../schemas/terminal.js";
import type { TerminalService } from "../services/terminal.service.js";

/** API v1.6 §6 quater — commandes Terminal déclaratives (aucune exécution serveur). */
export function terminalRouter(deps: {
  terminal: TerminalService;
  requireAdmin: RequestHandler;
  optionalAuth: RequestHandler;
}): Router {
  const { terminal, requireAdmin, optionalAuth } = deps;
  const router = Router();

  router.get("/commands", optionalAuth, validate({ query: terminalListQuery }), (req, res) => {
    const { status } = req.validatedQuery as TerminalListQuery;
    // Anonyme : forcé à "enabled".
    res.json({ items: terminal.list({ includeDisabled: Boolean(req.admin) && status === "all" }) });
  });

  router.post("/commands", requireAdmin, validate({ body: createTerminalCommandBody }), (req, res) => {
    res.status(201).json(terminal.create(req.body as CreateTerminalCommandInput));
  });

  // Déclarée avant `/commands/:id`.
  router.put("/commands/order", requireAdmin, validate({ body: terminalOrderBody }), (req, res) => {
    res.json({ items: terminal.reorder((req.body as TerminalOrderBody).ids) });
  });

  router.patch("/commands/:id", requireAdmin, validate({ params: idParams, body: updateTerminalCommandBody }), (req, res) => {
    const { id } = req.validatedParams as IdParams;
    res.json(terminal.update(id, req.body as UpdateTerminalCommandInput));
  });

  router.delete("/commands/:id", requireAdmin, validate({ params: idParams }), (req, res) => {
    const { id } = req.validatedParams as IdParams;
    terminal.remove(id);
    res.status(204).end();
  });

  return router;
}

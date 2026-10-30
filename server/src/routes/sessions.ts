import { HttpError } from "../utils/HttpError.js";
import { Router, type RequestHandler } from "express";
import { validate } from "../middlewares/validate.js";
import { sessionIdParams, sessionListQuery, type SessionIdParams, type SessionListQuery } from "../schemas/sessions.js";
import type { SessionService } from "../services/sessions.service.js";

/** API v1.10 §6 duodecies — sessions (admin) : liste, détail fusionné, export (droit d'accès), effacement. */
export function sessionsRouter(deps: { sessions: SessionService; requireAdmin: RequestHandler }): Router {
  const { sessions, requireAdmin } = deps;
  const router = Router();
  router.use(requireAdmin);

  router.get("/", validate({ query: sessionListQuery }), (req, res) => {
    res.json(sessions.list(req.validatedQuery as SessionListQuery));
  });

  router.get("/:sessionId/export", validate({ params: sessionIdParams }), (req, res) => {
    const { sessionId } = req.validatedParams as SessionIdParams;
    const data = sessions.export(sessionId);
    res.set({ "Content-Disposition": `attachment; filename="session-${sessionId}.json"`, "Cache-Control": "no-store" }).json(data);
  });

  router.get("/:sessionId", validate({ params: sessionIdParams }), (req, res) => {
    res.set("Cache-Control", "no-store").json(sessions.detail((req.validatedParams as SessionIdParams).sessionId));
  });

  router.delete("/:sessionId", validate({ params: sessionIdParams }), (req, res) => {
    const deleted = sessions.remove((req.validatedParams as SessionIdParams).sessionId);
    if (Object.values(deleted).every((n) => n === 0)) throw new HttpError(404, "NOT_FOUND", "Session introuvable.");
    res.json({ deleted });
  });

  return router;
}

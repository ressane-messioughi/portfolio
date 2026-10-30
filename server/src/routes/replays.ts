import { Router, type RequestHandler } from "express";
import { validate } from "../middlewares/validate.js";
import { chunkQuery, replayQuery, sessionIdParams, type ChunkQuery, type ReplayQuery, type SessionIdParams } from "../schemas/sessions.js";
import type { ReplayService } from "../services/replay.service.js";
import type { SessionService } from "../services/sessions.service.js";
import type { VisitService } from "../services/visits.service.js";
import type { Analytics } from "../schemas/settings.js";
import { notFoundError, validationError } from "../utils/HttpError.js";
import { requestContext } from "./visits.js";

/** API v1.10 §6 duodecies — replay (ingestion publique, lecture admin) et sessions (admin). Montés sur `/api`. */
export function replaysRouter(deps: {
  replay: ReplayService;
  sessions: SessionService;
  visits: VisitService;
  analytics: () => Analytics;
  requireAdmin: RequestHandler;
  optionalAuth: RequestHandler;
  replayLimiter: RequestHandler;
}): Router {
  const { replay, sessions, visits, analytics, requireAdmin, optionalAuth, replayLimiter } = deps;
  const router = Router();

  // Corps binaire gzip ≤ 256 Ko (express.raw monté en amont sur cette seule route, app.ts).
  router.post(
    "/replays/:sessionId/chunks",
    replayLimiter,
    optionalAuth,
    validate({ params: sessionIdParams, query: chunkQuery }),
    (req, res) => {
      const a = analytics();
      if (!a.enabled || !a.replayEnabled || req.admin) {
        res.status(204).end();
        return;
      }
      const visit = visits.verify((req.validatedParams as SessionIdParams).sessionId, requestContext(req));
      if (!visit) {
        res.status(204).end();
        return;
      }
      if (!Buffer.isBuffer(req.body) || req.body.length === 0) throw validationError([{ path: "body", message: "Corps gzip attendu." }]);
      replay.ingest(visit.id, (req.validatedQuery as ChunkQuery).seq, req.body, a.replayQuotaMb);
      res.status(204).end();
    },
  );

  router.get("/replays/:sessionId", requireAdmin, validate({ params: sessionIdParams, query: replayQuery }), (req, res) => {
    const result = replay.read((req.validatedParams as SessionIdParams).sessionId, (req.validatedQuery as ReplayQuery).fromSeq);
    if (!result) throw notFoundError("Aucun replay pour cette session.");
    res.set("Cache-Control", "no-store").json(result);
  });

  router.delete("/replays/:sessionId", requireAdmin, validate({ params: sessionIdParams }), (req, res) => {
    replay.remove((req.validatedParams as SessionIdParams).sessionId);
    res.status(204).end();
  });

  return router;
}

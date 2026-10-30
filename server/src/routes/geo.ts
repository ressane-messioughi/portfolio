import { Router, type RequestHandler } from "express";
import { validate } from "../middlewares/validate.js";
import { geoSearchQuery, type GeoSearchQuery } from "../schemas/geo.js";
import { GeoBusyError, type GeoService } from "../services/geo.service.js";

/** API v1.11 §6 quattuordecies — GET /api/geo/search (public, contrôle d'origine, `geoLimiter`). */
export function geoRouter(deps: { geo: GeoService; geoLimiter: RequestHandler; originCheck: RequestHandler }): Router {
  const router = Router();
  router.get("/search", deps.originCheck, deps.geoLimiter, validate({ query: geoSearchQuery }), async (req, res) => {
    const { q } = req.validatedQuery as GeoSearchQuery;
    try {
      res.json({ items: await deps.geo.search(q) });
    } catch (err) {
      if (err instanceof GeoBusyError) res.setHeader("Retry-After", String(err.retryAfterSec));
      throw err;
    }
  });
  return router;
}

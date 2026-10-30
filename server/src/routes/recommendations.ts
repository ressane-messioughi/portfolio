import { Router, type RequestHandler } from "express";
import { validate } from "../middlewares/validate.js";
import { idParams, type IdParams } from "../schemas/common.js";
import { idOrderBody, type IdOrderBody } from "../schemas/places.js";
import {
  RECOMMENDATION_THANKS,
  createRecommendationBody,
  recommendationListQuery,
  updateRecommendationBody,
  type CreateRecommendationInput,
  type RecommendationListQuery,
  type UpdateRecommendationInput,
} from "../schemas/recommendations.js";
import { PendingFullError, type RecommendationService } from "../services/recommendations.service.js";
import { notFoundError } from "../utils/HttpError.js";

/** API v1.11 §6 quattuordecies — recommandations (app Notes). */
export function recommendationsRouter(deps: {
  recommendations: RecommendationService;
  requireAdmin: RequestHandler;
  optionalAuth: RequestHandler;
  originCheck: RequestHandler;
  recommendationLimiter: RequestHandler;
}): Router {
  const { recommendations, requireAdmin, optionalAuth } = deps;
  const router = Router();
  const ensureEnabled: RequestHandler = (_req, _res, next) => next(recommendations.enabled() ? undefined : notFoundError("Recommandations désactivées."));

  router.get("/", optionalAuth, validate({ query: recommendationListQuery }), (req, res) => {
    if (!req.admin) {
      res.json({ items: recommendations.listPublic() });
      return;
    }
    res.json({ items: recommendations.listAdmin((req.validatedQuery as RecommendationListQuery).status) });
  });

  router.post(
    "/",
    ensureEnabled,
    deps.originCheck,
    deps.recommendationLimiter,
    validate({ body: createRecommendationBody }),
    async (req, res) => {
      try {
        await recommendations.submit(req.body as CreateRecommendationInput);
      } catch (err) {
        if (err instanceof PendingFullError) res.setHeader("Retry-After", String(err.retryAfterSec));
        throw err;
      }
      res.status(201).json({ message: RECOMMENDATION_THANKS });
    },
  );

  // Déclarées avant `/:id`.
  router.get("/pending-count", requireAdmin, (_req, res) => {
    res.json({ count: recommendations.pendingCount() });
  });

  router.put("/order", requireAdmin, validate({ body: idOrderBody }), (req, res) => {
    res.json({ items: recommendations.reorder((req.body as IdOrderBody).ids) });
  });

  router.patch("/:id", requireAdmin, validate({ params: idParams, body: updateRecommendationBody }), (req, res) => {
    res.json(recommendations.update((req.validatedParams as IdParams).id, req.body as UpdateRecommendationInput));
  });

  router.delete("/:id", requireAdmin, validate({ params: idParams }), (req, res) => {
    recommendations.remove((req.validatedParams as IdParams).id);
    res.status(204).end();
  });

  return router;
}

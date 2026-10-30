import { Router, type RequestHandler } from "express";
import { validate } from "../middlewares/validate.js";
import { idParams, type IdParams } from "../schemas/common.js";
import {
  createTrackBody,
  updateTrackBody,
  trackListQuery,
  trackOrderBody,
  type CreateTrackInput,
  type UpdateTrackInput,
  type TrackListQuery,
  type TrackOrderBody,
} from "../schemas/track.js";
import type { TrackService } from "../services/track.service.js";

/** API v1.7.1 §6 septies — bibliothèque audio (Musique). Les fichiers ne sont jamais supprimés. */
export function tracksRouter(deps: { tracks: TrackService; requireAdmin: RequestHandler; optionalAuth: RequestHandler }): Router {
  const { tracks, requireAdmin, optionalAuth } = deps;
  const router = Router();

  router.get("/", optionalAuth, validate({ query: trackListQuery }), (req, res) => {
    const { status } = req.validatedQuery as TrackListQuery;
    // Anonyme : forcé à "published".
    res.json({ items: tracks.list({ includeUnpublished: Boolean(req.admin) && status === "all" }) });
  });

  router.post("/", requireAdmin, validate({ body: createTrackBody }), (req, res) => {
    res.status(201).json(tracks.create(req.body as CreateTrackInput));
  });

  // Déclarée avant `/:id`.
  router.put("/order", requireAdmin, validate({ body: trackOrderBody }), (req, res) => {
    res.json({ items: tracks.reorder((req.body as TrackOrderBody).ids) });
  });

  router.patch("/:id", requireAdmin, validate({ params: idParams, body: updateTrackBody }), (req, res) => {
    const { id } = req.validatedParams as IdParams;
    res.json(tracks.update(id, req.body as UpdateTrackInput));
  });

  router.delete("/:id", requireAdmin, validate({ params: idParams }), (req, res) => {
    const { id } = req.validatedParams as IdParams;
    tracks.remove(id);
    res.status(204).end();
  });

  return router;
}

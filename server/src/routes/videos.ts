import { Router, type RequestHandler } from "express";
import { validate } from "../middlewares/validate.js";
import { idParams, type IdParams } from "../schemas/common.js";
import {
  createVideoBody,
  updateVideoBody,
  videoListQuery,
  videoOrderBody,
  type CreateVideoInput,
  type UpdateVideoInput,
  type VideoListQuery,
  type VideoOrderBody,
} from "../schemas/video.js";
import type { VideoService } from "../services/video.service.js";

/** API v1.7 §6 sexies — vidéos (QuickTime Player). Les fichiers ne sont jamais supprimés. */
export function videosRouter(deps: { videos: VideoService; requireAdmin: RequestHandler; optionalAuth: RequestHandler }): Router {
  const { videos, requireAdmin, optionalAuth } = deps;
  const router = Router();

  router.get("/", optionalAuth, validate({ query: videoListQuery }), (req, res) => {
    const { status } = req.validatedQuery as VideoListQuery;
    // Anonyme : forcé à "published".
    res.json({ items: videos.list({ includeUnpublished: Boolean(req.admin) && status === "all" }) });
  });

  router.post("/", requireAdmin, validate({ body: createVideoBody }), (req, res) => {
    res.status(201).json(videos.create(req.body as CreateVideoInput));
  });

  // Déclarée avant `/:id`.
  router.put("/order", requireAdmin, validate({ body: videoOrderBody }), (req, res) => {
    res.json({ items: videos.reorder((req.body as VideoOrderBody).ids) });
  });

  router.patch("/:id", requireAdmin, validate({ params: idParams, body: updateVideoBody }), (req, res) => {
    const { id } = req.validatedParams as IdParams;
    res.json(videos.update(id, req.body as UpdateVideoInput));
  });

  router.delete("/:id", requireAdmin, validate({ params: idParams }), (req, res) => {
    const { id } = req.validatedParams as IdParams;
    videos.remove(id);
    res.status(204).end();
  });

  return router;
}

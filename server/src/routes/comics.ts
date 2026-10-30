import { Router, type RequestHandler } from "express";
import { validate } from "../middlewares/validate.js";
import { createComicBody, updateComicBody, type CreateComicInput, type UpdateComicInput } from "../schemas/comics.js";
import { idParams, slugParams, type IdParams, type SlugParams } from "../schemas/common.js";
import { idOrderBody, type IdOrderBody } from "../schemas/places.js";
import type { ComicService } from "../services/comics.service.js";

/** API v1.12 §6 quindecies — Livre (`#/livre[/slug]`). */
export function comicsRouter(deps: { comics: ComicService; requireAdmin: RequestHandler; optionalAuth: RequestHandler }): Router {
  const { comics, requireAdmin, optionalAuth } = deps;
  const router = Router();

  router.get("/", optionalAuth, (req, res) => {
    res.json({ items: comics.list(Boolean(req.admin)) });
  });

  router.post("/", requireAdmin, validate({ body: createComicBody }), (req, res) => {
    res.status(201).json(comics.create(req.body as CreateComicInput));
  });

  // Déclarée avant `/:slug` et `/:id`.
  router.put("/order", requireAdmin, validate({ body: idOrderBody }), (req, res) => {
    res.json({ items: comics.reorder((req.body as IdOrderBody).ids) });
  });

  router.get("/:slug", optionalAuth, validate({ params: slugParams }), (req, res) => {
    res.json(comics.getBySlug((req.validatedParams as SlugParams).slug, Boolean(req.admin)));
  });

  router.patch("/:id", requireAdmin, validate({ params: idParams, body: updateComicBody }), (req, res) => {
    res.json(comics.update((req.validatedParams as IdParams).id, req.body as UpdateComicInput));
  });

  router.delete("/:id", requireAdmin, validate({ params: idParams }), (req, res) => {
    comics.remove((req.validatedParams as IdParams).id);
    res.status(204).end();
  });

  return router;
}

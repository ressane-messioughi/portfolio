import { Router, type RequestHandler } from "express";
import { validate } from "../middlewares/validate.js";
import { idParams, slugParams, type IdParams, type SlugParams } from "../schemas/common.js";
import { createPageBody, updatePageBody, type CreatePageInput, type UpdatePageInput } from "../schemas/pages.js";
import type { PageService } from "../services/pages.service.js";

/** API v1.12 §6 quindecies — pages libres (`#/page/<slug>`). */
export function pagesRouter(deps: { pages: PageService; requireAdmin: RequestHandler; optionalAuth: RequestHandler }): Router {
  const { pages, requireAdmin, optionalAuth } = deps;
  const router = Router();

  router.get("/", optionalAuth, (req, res) => {
    res.json({ items: pages.list(Boolean(req.admin)) });
  });

  router.get("/:slug", optionalAuth, validate({ params: slugParams }), (req, res) => {
    res.json(pages.getBySlug((req.validatedParams as SlugParams).slug, Boolean(req.admin)));
  });

  router.post("/", requireAdmin, validate({ body: createPageBody }), (req, res) => {
    res.status(201).json(pages.create(req.body as CreatePageInput));
  });

  router.patch("/:id", requireAdmin, validate({ params: idParams, body: updatePageBody }), (req, res) => {
    res.json(pages.update((req.validatedParams as IdParams).id, req.body as UpdatePageInput));
  });

  router.delete("/:id", requireAdmin, validate({ params: idParams }), (req, res) => {
    pages.remove((req.validatedParams as IdParams).id);
    res.status(204).end();
  });

  return router;
}

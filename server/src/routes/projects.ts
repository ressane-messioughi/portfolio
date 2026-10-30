import { Router, type RequestHandler } from "express";
import { validate } from "../middlewares/validate.js";
import { idParams, slugParams, type IdParams, type SlugParams } from "../schemas/common.js";
import {
  projectBody,
  projectListQuery,
  projectOrderBody,
  type ProjectInput,
  type ProjectListQuery,
  type ProjectOrderBody,
} from "../schemas/project.js";
import type { ProjectService } from "../services/project.service.js";

export function projectsRouter(deps: {
  projects: ProjectService;
  requireAdmin: RequestHandler;
  optionalAuth: RequestHandler;
}): Router {
  const { projects, requireAdmin, optionalAuth } = deps;
  const router = Router();

  router.get("/", optionalAuth, validate({ query: projectListQuery }), (req, res) => {
    const query = req.validatedQuery as ProjectListQuery;
    const includeUnpublished = Boolean(req.admin) && query.status === "all";
    res.json({ items: projects.list({ featured: query.featured, includeUnpublished }) });
  });

  router.get("/:slug", optionalAuth, validate({ params: slugParams }), (req, res) => {
    const { slug } = req.validatedParams as SlugParams;
    res.json(projects.getBySlug(slug, Boolean(req.admin)));
  });

  router.post("/", requireAdmin, validate({ body: projectBody }), (req, res) => {
    res.status(201).json(projects.create(req.body as ProjectInput));
  });

  // Déclarée avant `/:id`.
  router.put("/order", requireAdmin, validate({ body: projectOrderBody }), (req, res) => {
    res.json({ items: projects.reorder((req.body as ProjectOrderBody).ids) });
  });

  router.put("/:id", requireAdmin, validate({ params: idParams, body: projectBody }), (req, res) => {
    const { id } = req.validatedParams as IdParams;
    res.json(projects.replace(id, req.body as ProjectInput));
  });

  router.delete("/:id", requireAdmin, validate({ params: idParams }), (req, res) => {
    const { id } = req.validatedParams as IdParams;
    projects.remove(id);
    res.status(204).end();
  });

  return router;
}

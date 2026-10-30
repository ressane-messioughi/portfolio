import { Router, type RequestHandler } from "express";
import { validate } from "../middlewares/validate.js";
import {
  createPostBody,
  postListQuery,
  updatePostBody,
  type CreatePostInput,
  type PostListQuery,
  type UpdatePostInput,
} from "../schemas/blog.js";
import { idParams, slugParams, type IdParams, type SlugParams } from "../schemas/common.js";
import type { BlogService } from "../services/blog.service.js";

export function blogRouter(deps: { blog: BlogService; requireAdmin: RequestHandler; optionalAuth: RequestHandler }): Router {
  const { blog, requireAdmin, optionalAuth } = deps;
  const router = Router();

  router.get("/posts", optionalAuth, validate({ query: postListQuery }), (req, res) => {
    res.json(blog.list(req.validatedQuery as PostListQuery, Boolean(req.admin)));
  });

  router.get("/posts/:slug", optionalAuth, validate({ params: slugParams }), (req, res) => {
    const { slug } = req.validatedParams as SlugParams;
    res.json(blog.getBySlug(slug, Boolean(req.admin)));
  });

  router.get("/tags", (_req, res) => {
    res.json({ items: blog.tags() });
  });

  router.post("/posts", requireAdmin, validate({ body: createPostBody }), (req, res) => {
    res.status(201).json(blog.create(req.body as CreatePostInput));
  });

  router.patch("/posts/:id", requireAdmin, validate({ params: idParams, body: updatePostBody }), (req, res) => {
    const { id } = req.validatedParams as IdParams;
    res.json(blog.update(id, req.body as UpdatePostInput));
  });

  router.delete("/posts/:id", requireAdmin, validate({ params: idParams }), (req, res) => {
    const { id } = req.validatedParams as IdParams;
    blog.remove(id);
    res.status(204).end();
  });

  return router;
}

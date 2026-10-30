import { Router } from "express";
import type { GithubService } from "../services/github.service.js";

/** API v1.7 §6 quinquies — profil GitHub public pour le Safari interne. */
export function githubRouter(deps: { github: GithubService }): Router {
  const router = Router();

  router.get("/profile", async (_req, res) => {
    const profile = await deps.github.getProfile();
    res.set("Cache-Control", "public, max-age=300").json(profile);
  });

  return router;
}

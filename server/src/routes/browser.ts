import { Router, type RequestHandler } from "express";
import { validate } from "../middlewares/validate.js";
import { browserCheckQuery, type BrowserCheckQuery } from "../schemas/browser.js";
import type { BrowserCheckService } from "../services/browserCheck.service.js";

/** API v1.9 §6 nonies — Safari : le site accepte-t-il l'intégration en iframe ? */
export function browserRouter(deps: { browserCheck: BrowserCheckService; browserCheckLimiter: RequestHandler }): Router {
  const router = Router();

  router.get("/check", deps.browserCheckLimiter, validate({ query: browserCheckQuery }), async (req, res) => {
    const { url } = req.validatedQuery as BrowserCheckQuery;
    res.set("Cache-Control", "no-store").json(await deps.browserCheck.check(url));
  });

  return router;
}

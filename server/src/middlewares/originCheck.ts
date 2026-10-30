import type { RequestHandler } from "express";
import { HttpError } from "../utils/HttpError.js";

/**
 * v1.11 (R-33, R-50) : appel réservé au portfolio. `Sec-Fetch-Site` présent et ni `same-origin` ni `none` → 403 ;
 * `Origin` présent hors `CORS_ORIGIN` → 403 ; `requireOrigin` : `Origin` absent → 403.
 */
export function originCheck(allowedOrigins: string[], opts: { requireOrigin?: boolean } = {}): RequestHandler {
  const allowed = new Set(allowedOrigins);
  const forbidden = () => new HttpError(403, "FORBIDDEN_ORIGIN", "Appel refusé : réservé au portfolio.");
  return (req, _res, next) => {
    const site = req.get("sec-fetch-site");
    if (site !== undefined && site !== "same-origin" && site !== "none") return next(forbidden());
    const origin = req.get("origin");
    if (origin === undefined ? opts.requireOrigin : !allowed.has(origin)) return next(forbidden());
    next();
  };
}

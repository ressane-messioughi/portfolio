import type { RequestHandler } from "express";
import type { z } from "zod";
import { validationError, type ErrorDetail } from "../utils/HttpError.js";

type Schemas = {
  body?: z.ZodType;
  query?: z.ZodType;
  params?: z.ZodType;
};

export function zodDetails(error: z.ZodError): ErrorDetail[] {
  return error.issues.map((issue) => ({
    path: issue.path.map(String).join("."),
    message: issue.message,
  }));
}

/**
 * Valide `params`, `query` puis `body` avec zod.
 * Résultats : `req.validatedParams`, `req.validatedQuery`, `req.body` (remplacé par la version nettoyée).
 */
export function validate(schemas: Schemas): RequestHandler {
  return (req, _res, next) => {
    if (schemas.params) {
      const result = schemas.params.safeParse(req.params);
      if (!result.success) {
        const message = result.error.issues.some((i) => i.path[0] === "id") ? "Identifiant invalide." : undefined;
        throw validationError(zodDetails(result.error), message);
      }
      req.validatedParams = result.data;
    }
    if (schemas.query) {
      const result = schemas.query.safeParse(req.query);
      if (!result.success) throw validationError(zodDetails(result.error), "Paramètres de recherche invalides.");
      req.validatedQuery = result.data;
    }
    if (schemas.body) {
      const result = schemas.body.safeParse(req.body ?? {});
      if (!result.success) throw validationError(zodDetails(result.error));
      req.body = result.data;
    }
    next();
  };
}

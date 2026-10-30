import type { ErrorRequestHandler, RequestHandler } from "express";
import multer from "multer";
import { ZodError } from "zod";
import { HttpError } from "../utils/HttpError.js";
import { formatMb } from "./upload.js";
import { zodDetails } from "./validate.js";

/** Route inconnue (après toutes les routes et fichiers statiques). */
export const notFound: RequestHandler = (req, _res, next) => {
  next(new HttpError(404, "NOT_FOUND", `Route introuvable : ${req.method} ${req.path}`));
};

type BodyParserError = Error & { type?: string; status?: number };

function toHttpError(err: unknown, uploadMaxBytes: number): HttpError | null {
  if (err instanceof HttpError) return err;
  if (err instanceof ZodError) return new HttpError(400, "VALIDATION_ERROR", "Données invalides.", zodDetails(err));
  if (err instanceof multer.MulterError) {
    if (err.code === "LIMIT_FILE_SIZE") {
      return new HttpError(413, "PAYLOAD_TOO_LARGE", `Fichier trop volumineux (${formatMb(uploadMaxBytes)} Mo maximum).`);
    }
    if (err.code === "LIMIT_UNEXPECTED_FILE" || err.code === "LIMIT_FILE_COUNT") {
      return new HttpError(400, "VALIDATION_ERROR", "Un seul fichier attendu, dans le champ « file ».", [
        { path: "file", message: "Un seul fichier attendu, dans le champ « file »." },
      ]);
    }
    return new HttpError(400, "VALIDATION_ERROR", "Envoi de fichier invalide.", [{ path: "file", message: err.message }]);
  }
  if (err instanceof Error) {
    const { type, status } = err as BodyParserError;
    if (type === "entity.parse.failed") return new HttpError(400, "INVALID_JSON", "Le corps de la requête n'est pas un JSON valide.");
    if (type === "entity.too.large" || status === 413) {
      return new HttpError(413, "PAYLOAD_TOO_LARGE", "Corps de requête trop volumineux (1 Mo maximum).");
    }
    // Erreurs « multipart » de busboy (corps mal formé).
    if (err.message.startsWith("Multipart:") || err.message === "Unexpected end of form") {
      return new HttpError(400, "VALIDATION_ERROR", "Envoi de fichier invalide.", [{ path: "file", message: err.message }]);
    }
    if (typeof status === "number" && status >= 400 && status < 500) {
      return new HttpError(status, status === 404 ? "NOT_FOUND" : "VALIDATION_ERROR", "Requête invalide.");
    }
  }
  return null;
}

export function createErrorHandler(options: { uploadMaxBytes: number }): ErrorRequestHandler {
  return (err, req, res, _next) => {
    const httpError = toHttpError(err, options.uploadMaxBytes);
    if (httpError) {
      if (httpError.status >= 500) req.log?.error({ err }, "erreur serveur");
      res.status(httpError.status).json(httpError.toJSON());
      return;
    }
    req.log?.error({ err }, "erreur inattendue");
    res.status(500).json(new HttpError(500, "INTERNAL_ERROR", "Une erreur interne est survenue.").toJSON());
  };
}

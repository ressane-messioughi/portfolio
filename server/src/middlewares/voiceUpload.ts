import type { RequestHandler } from "express";
import multer from "multer";
import { VOICE_MAX_BYTES } from "../schemas/voice.js";
import { HttpError } from "../utils/HttpError.js";

/**
 * v1.12 : multipart du mémo vocal, en mémoire : 1 fichier `audio` ≤ 2 Mo (coupé au flux), champs texte bornés.
 * Les erreurs multer sont traduites ici (le gestionnaire global connaît seulement /api/uploads).
 */
export function createVoiceUpload(): RequestHandler {
  const parser = multer({
    storage: multer.memoryStorage(),
    // R-63 : limites complètes (durationSec, name, email, consent, website + 1 champ de marge ; 1 fichier).
    limits: { fileSize: VOICE_MAX_BYTES, files: 1, fields: 6, fieldSize: 1024, parts: 8, headerPairs: 50 },
  }).single("audio");
  return (req, res, next) => {
    if (!req.is("multipart/form-data")) {
      next(new HttpError(400, "VALIDATION_ERROR", "Envoi multipart/form-data attendu.", [{ path: "audio", message: "Fichier audio attendu." }]));
      return;
    }
    parser(req, res, (err: unknown) => {
      if (!err) return next();
      if (err instanceof multer.MulterError) {
        if (err.code === "LIMIT_FILE_SIZE") return next(new HttpError(413, "PAYLOAD_TOO_LARGE", "Fichier trop volumineux (2 Mo maximum)."));
        if (err.code === "LIMIT_UNEXPECTED_FILE" || err.code === "LIMIT_FILE_COUNT") {
          return next(
            new HttpError(400, "VALIDATION_ERROR", "Un seul fichier attendu, dans le champ « audio ».", [
              { path: "audio", message: "Un seul fichier attendu, dans le champ « audio »." },
            ]),
          );
        }
        // Champs trop nombreux ou trop longs, parties en trop… (message multer anglais non exposé).
        return next(
          new HttpError(400, "VALIDATION_ERROR", "Envoi de fichier invalide.", [
            { path: "audio", message: "Formulaire invalide : champs trop nombreux ou trop longs." },
          ]),
        );
      }
      next(err);
    });
  };
}

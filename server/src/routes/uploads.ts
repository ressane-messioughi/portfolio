import { Router, type RequestHandler } from "express";
import { uploadKindOf } from "../middlewares/upload.js";
import { HttpError } from "../utils/HttpError.js";

export function uploadsRouter(deps: {
  requireAdmin: RequestHandler;
  uploadLimiter: RequestHandler;
  fileUpload: RequestHandler;
}): Router {
  const router = Router();

  router.post("/", deps.uploadLimiter, deps.requireAdmin, deps.fileUpload, (req, res) => {
    const file = req.file;
    if (!file) {
      throw new HttpError(400, "VALIDATION_ERROR", "Aucun fichier reçu.", [
        { path: "file", message: "Le champ « file » est obligatoire." },
      ]);
    }
    res.status(201).json({
      url: `/uploads/${file.filename}`,
      filename: file.filename,
      size: file.size,
      mimeType: file.mimetype,
      kind: uploadKindOf(file.mimetype),
      // v1.8.1 : null pour GIF, vidéo, audio, PDF.
      variants: (res.locals.uploadVariants as unknown) ?? null,
    });
  });

  return router;
}

import fs from "node:fs";
import { Router, type RequestHandler } from "express";
import { validate, zodDetails } from "../middlewares/validate.js";
import { idParams, type IdParams } from "../schemas/common.js";
import { VOICE_THANKS, updateVoiceBody, voiceFieldsBody, type UpdateVoiceInput } from "../schemas/voice.js";
import { VoiceFullError, type VoiceService } from "../services/voice.service.js";
import { HttpError, notFoundError, validationError } from "../utils/HttpError.js";

const AUDIO_CSP = "default-src 'none'; sandbox";

/** `Range: bytes=a-b` (une seule plage). null = absent ; "invalid" = 416. */
function parseRange(header: string | undefined, size: number): { start: number; end: number } | null | "invalid" {
  if (!header) return null;
  const m = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!m || (m[1] === "" && m[2] === "")) return "invalid";
  let start: number;
  let end: number;
  if (m[1] === "") {
    const suffix = Number(m[2]);
    if (suffix === 0) return "invalid";
    start = Math.max(0, size - suffix);
    end = size - 1;
  } else {
    start = Number(m[1]);
    end = m[2] === "" ? size - 1 : Math.min(Number(m[2]), size - 1);
  }
  if (start >= size || start > end) return "invalid";
  return { start, end };
}

/** API v1.12 §6 quindecies — messages vocaux (dépôt public, écoute admin). */
export function voiceRouter(deps: {
  voice: VoiceService;
  requireAdmin: RequestHandler;
  originCheck: RequestHandler;
  voiceLimiter: RequestHandler;
  voiceUpload: RequestHandler;
}): Router {
  const { voice, requireAdmin } = deps;
  const router = Router();
  const ensureEnabled: RequestHandler = (_req, _res, next) => next(voice.enabled() ? undefined : notFoundError("Messages vocaux désactivés."));

  // R-62 : enabled → origine → limiteur → plafonds → multer.
  const ensureCapacity: RequestHandler = (_req, res, next) => {
    try {
      voice.assertCapacity();
      next();
    } catch (err) {
      if (err instanceof VoiceFullError) res.setHeader("Retry-After", String(err.retryAfterSec));
      next(err);
    }
  };

  router.post("/", ensureEnabled, deps.originCheck, deps.voiceLimiter, ensureCapacity, deps.voiceUpload, async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    // Pot de miel rempli : 201 sans rien stocker ni envoyer.
    if (typeof body.website === "string" && body.website.trim() !== "") {
      req.log?.warn("message vocal ignoré (pot de miel rempli)");
      res.status(201).json({ message: VOICE_THANKS });
      return;
    }
    const parsed = voiceFieldsBody.safeParse(body);
    if (!parsed.success) throw validationError(zodDetails(parsed.error));
    if (!req.file) throw validationError([{ path: "audio", message: "Fichier audio attendu (champ « audio »)." }]);
    try {
      await voice.submit(parsed.data, req.file);
    } catch (err) {
      if (err instanceof VoiceFullError) res.setHeader("Retry-After", String(err.retryAfterSec));
      throw err;
    }
    res.status(201).json({ message: VOICE_THANKS });
  });

  router.get("/", requireAdmin, (_req, res) => {
    res.json({ items: voice.list() });
  });

  // Déclarée avant `/:id`.
  router.get("/unread-count", requireAdmin, (_req, res) => {
    res.json({ count: voice.unreadCount() });
  });

  router.get("/:id/audio", requireAdmin, validate({ params: idParams }), async (req, res, next) => {
    const id = (req.validatedParams as IdParams).id;
    // v1.13 : ?format=m4a → copie AAC pour les navigateurs qui ne lisent pas WebM/Ogg (Safari).
    const file = req.query.format === "m4a" ? await voice.compatAudio(id) : voice.audio(id);
    res.set({
      "Content-Type": file.mime,
      "Cache-Control": "no-store",
      "Content-Disposition": "inline",
      "Content-Security-Policy": AUDIO_CSP,
      "Accept-Ranges": "bytes",
    });
    const range = parseRange(req.get("range"), file.size);
    if (range === "invalid") {
      res.status(416).set("Content-Range", `bytes */${file.size}`).end();
      return;
    }
    const { start, end } = range ?? { start: 0, end: file.size - 1 };
    if (range) res.status(206).set("Content-Range", `bytes ${start}-${end}/${file.size}`);
    res.set("Content-Length", String(end - start + 1));
    if (req.method === "HEAD") {
      res.end();
      return;
    }
    const stream = fs.createReadStream(file.path, { start, end });
    stream.on("error", (err) => (res.headersSent ? res.destroy(err) : next(new HttpError(404, "NOT_FOUND", "Fichier audio introuvable."))));
    stream.pipe(res);
  });

  router.patch("/:id", requireAdmin, validate({ params: idParams, body: updateVoiceBody }), (req, res) => {
    res.json(voice.update((req.validatedParams as IdParams).id, (req.body as UpdateVoiceInput).listened));
  });

  router.delete("/:id", requireAdmin, validate({ params: idParams }), (req, res) => {
    voice.remove((req.validatedParams as IdParams).id);
    res.status(204).end();
  });

  return router;
}

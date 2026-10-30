import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { NextFunction, Request, RequestHandler, Response } from "express";
import multer from "multer";
import type { Config } from "../config/env.js";
import {
  TooManyPixelsError,
  originalUuid,
  processUploadedGif,
  processUploadedImage,
  removeVariants,
  variantFilename,
  type ImageVariants,
} from "../services/imageVariants.js";
import { HttpError } from "../utils/HttpError.js";

/** API v1.6 / v1.7.1 §3 bis : familles d'upload. */
export type UploadKind = "image" | "video" | "pdf" | "audio";

type FileType = { kind: UploadKind; extensions: string[] };

/** MIME autorisé → famille + extensions acceptées (la première sert au nom stocké). SVG volontairement absent. */
export const ALLOWED_UPLOAD_TYPES: Record<string, FileType> = {
  "image/jpeg": { kind: "image", extensions: ["jpg", "jpeg"] },
  "image/png": { kind: "image", extensions: ["png"] },
  "image/webp": { kind: "image", extensions: ["webp"] },
  "image/gif": { kind: "image", extensions: ["gif"] },
  "image/avif": { kind: "image", extensions: ["avif"] },
  "video/mp4": { kind: "video", extensions: ["mp4"] },
  "video/webm": { kind: "video", extensions: ["webm"] },
  "application/pdf": { kind: "pdf", extensions: ["pdf"] },
  // v1.7.1 : audio (alias MIME courants des navigateurs inclus).
  "audio/mpeg": { kind: "audio", extensions: ["mp3"] },
  "audio/mp4": { kind: "audio", extensions: ["m4a"] },
  "audio/x-m4a": { kind: "audio", extensions: ["m4a"] },
  "audio/aac": { kind: "audio", extensions: ["aac"] },
  "audio/ogg": { kind: "audio", extensions: ["ogg", "oga"] },
  "audio/wav": { kind: "audio", extensions: ["wav"] },
  "audio/x-wav": { kind: "audio", extensions: ["wav"] },
  "audio/wave": { kind: "audio", extensions: ["wav"] },
  "audio/flac": { kind: "audio", extensions: ["flac"] },
  "audio/x-flac": { kind: "audio", extensions: ["flac"] },
};

export const uploadKindOf = (mimeType: string): UploadKind | null => ALLOWED_UPLOAD_TYPES[mimeType]?.kind ?? null;

const KIND_LABEL: Record<UploadKind, string> = { image: "une image", video: "une vidéo", pdf: "un PDF", audio: "un fichier audio" };

type UploadLimits = Pick<Config, "uploadMaxBytes" | "uploadVideoMaxBytes" | "uploadPdfMaxBytes" | "uploadAudioMaxBytes">;

const LIMIT_KEY: Record<UploadKind, keyof UploadLimits> = {
  image: "uploadMaxBytes",
  video: "uploadVideoMaxBytes",
  pdf: "uploadPdfMaxBytes",
  audio: "uploadAudioMaxBytes",
};

export const limitFor = (kind: UploadKind, config: UploadLimits): number => config[LIMIT_KEY[kind]];

/** Plus grande des limites : celle de multer (la limite propre à la famille est vérifiée après réception). */
export const maxUploadBytes = (config: UploadLimits): number =>
  Math.max(config.uploadMaxBytes, config.uploadVideoMaxBytes, config.uploadPdfMaxBytes, config.uploadAudioMaxBytes);

export const formatMb = (bytes: number): string => `${Math.round((bytes / (1024 * 1024)) * 10) / 10}`;

function extensionOf(filename: string): string {
  return path.extname(filename).slice(1).toLowerCase();
}

const unsupportedMediaType = (): HttpError =>
  new HttpError(
    415,
    "UNSUPPORTED_MEDIA_TYPE",
    "Type de fichier non autorisé. Formats acceptés : JPEG, PNG, WebP, GIF, AVIF, MP4, WebM, PDF, MP3, M4A, AAC, OGG, WAV, FLAC.",
  );

const SIGNATURE_BYTES = 32;

function startsWith(buf: Buffer, bytes: number[], offset = 0): boolean {
  if (buf.length < offset + bytes.length) return false;
  return bytes.every((b, i) => buf[offset + i] === b);
}

function ascii(buf: Buffer, start: number, end: number): string {
  return buf.length >= end ? buf.toString("latin1", start, end) : "";
}

/** Vérifie les octets magiques (signature) du fichier pour le MIME déclaré. */
export function matchesSignature(mimeType: string, head: Buffer): boolean {
  switch (mimeType) {
    case "image/jpeg":
      return startsWith(head, [0xff, 0xd8, 0xff]);
    case "image/png":
      return startsWith(head, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    case "image/gif": {
      const sig = ascii(head, 0, 6);
      return sig === "GIF87a" || sig === "GIF89a";
    }
    case "image/webp":
      return ascii(head, 0, 4) === "RIFF" && ascii(head, 8, 12) === "WEBP";
    case "image/avif": {
      // Boîte ISO-BMFF « ftyp » : major brand ou compatible brands avif/avis.
      if (ascii(head, 4, 8) !== "ftyp") return false;
      const boxSize = Math.min(head.readUInt32BE(0), head.length);
      for (let off = 8; off + 4 <= boxSize; off += 4) {
        if (off === 12) continue; // minor_version
        const brand = ascii(head, off, off + 4);
        if (brand === "avif" || brand === "avis") return true;
      }
      return false;
    }
    case "video/mp4":
      // ISO-BMFF : boîte « ftyp » aux octets 4–7.
      return ascii(head, 4, 8) === "ftyp";
    case "video/webm":
      // EBML : 1A 45 DF A3 aux octets 0–3.
      return startsWith(head, [0x1a, 0x45, 0xdf, 0xa3]);
    case "application/pdf":
      return ascii(head, 0, 5) === "%PDF-";
    // v1.7.1 : audio.
    case "audio/mpeg":
      // Étiquette ID3, ou synchro de trame MPEG (FF Ex/Fx).
      return ascii(head, 0, 3) === "ID3" || (head.length >= 2 && head[0] === 0xff && (head[1]! & 0xe0) === 0xe0);
    case "audio/mp4":
    case "audio/x-m4a":
      return ascii(head, 4, 8) === "ftyp";
    case "audio/aac":
      // ADTS : FF F1 (MPEG-4) ou FF F9 (MPEG-2).
      return startsWith(head, [0xff, 0xf1]) || startsWith(head, [0xff, 0xf9]);
    case "audio/ogg":
      return ascii(head, 0, 4) === "OggS";
    case "audio/wav":
    case "audio/x-wav":
    case "audio/wave":
      return ascii(head, 0, 4) === "RIFF" && ascii(head, 8, 12) === "WAVE";
    case "audio/flac":
    case "audio/x-flac":
      return ascii(head, 0, 4) === "fLaC";
    default:
      return false;
  }
}

async function readHead(filePath: string): Promise<Buffer> {
  const handle = await fs.promises.open(filePath, "r");
  try {
    const buf = Buffer.alloc(SIGNATURE_BYTES);
    const { bytesRead } = await handle.read(buf, 0, SIGNATURE_BYTES, 0);
    return buf.subarray(0, bytesRead);
  } finally {
    await handle.close();
  }
}

async function removeQuietly(filePath: string): Promise<void> {
  try {
    await fs.promises.rm(filePath, { force: true });
  } catch {
    // Suppression best effort : la requête est rejetée quoi qu'il arrive.
  }
}

/**
 * Middleware : un seul fichier, champ `file`, stocké sous `<uuid>.<ext>` dans `uploadDir`.
 * Contrôle MIME + extension (avant écriture), puis signature binaire et limite de la famille (après écriture) ;
 * un fichier refusé est supprimé (415 signature incohérente, 413 trop volumineux pour sa famille).
 */
export function createFileUpload(config: Pick<Config, "uploadDir"> & UploadLimits): RequestHandler {
  fs.mkdirSync(config.uploadDir, { recursive: true });

  const storage = multer.diskStorage({
    destination: config.uploadDir,
    filename: (_req, file, cb) => {
      // Extension d'origine si elle est autorisée pour ce MIME (ex. .oga, .jpeg), sinon la première de la liste.
      const allowed = ALLOWED_UPLOAD_TYPES[file.mimetype]?.extensions ?? [];
      const original = extensionOf(file.originalname);
      const ext = allowed.includes(original) ? original : (allowed[0] ?? "bin");
      cb(null, `${randomUUID()}.${ext}`);
    },
  });

  const multerUpload = multer({
    storage,
    limits: { fileSize: maxUploadBytes(config), files: 1, fields: 5 },
    fileFilter: (_req, file, cb) => {
      const type = ALLOWED_UPLOAD_TYPES[file.mimetype];
      if (!type || !type.extensions.includes(extensionOf(file.originalname))) {
        cb(unsupportedMediaType());
        return;
      }
      cb(null, true);
    },
  }).single("file");

  async function verify(req: Request): Promise<HttpError | null> {
    const file = req.file;
    if (!file) return null;
    const kind = uploadKindOf(file.mimetype);
    let ok = false;
    try {
      ok = kind !== null && matchesSignature(file.mimetype, await readHead(file.path));
    } catch {
      ok = false;
    }
    let error: HttpError | null = ok ? null : unsupportedMediaType();
    if (!error && kind) {
      const limit = limitFor(kind, config);
      if (file.size > limit) {
        error = new HttpError(
          413,
          "PAYLOAD_TOO_LARGE",
          `Fichier trop volumineux (${formatMb(limit)} Mo maximum pour ${KIND_LABEL[kind]}).`,
        );
      }
    }
    if (error) {
      await removeQuietly(file.path);
      req.file = undefined;
    }
    return error;
  }

  /**
   * v1.8.1 : image (hors GIF) réécrite sans métadonnées, orientation appliquée, + variantes WebP 480/960/1600.
   * > 40 MP → 400 sur `file` (original et variantes supprimés). Image à signature valide mais non décodable par
   * sharp (codec absent, fichier minimal) : conservée telle quelle, sans variantes (comportement v1.6).
   */
  async function makeVariants(req: Request): Promise<{ error: HttpError | null; variants: ImageVariants | null }> {
    const file = req.file;
    if (!file || uploadKindOf(file.mimetype) !== "image") return { error: null, variants: null };
    const isGif = file.mimetype === "image/gif";
    const uuid = isGif ? null : originalUuid(file.filename);
    try {
      if (isGif) {
        file.size = await processUploadedGif(file.path);
        return { error: null, variants: null };
      }
      file.size = await processUploadedImage(file.path);
      if (!uuid) return { error: null, variants: null };
      const url = (w: number) => `/uploads/${variantFilename(uuid, w)}`;
      return { error: null, variants: { w480: url(480), w960: url(960), w1600: url(1600) } };
    } catch (err) {
      await removeQuietly(`${file.path}.tmp`);
      if (uuid) await removeVariants(path.dirname(file.path), uuid);
      await removeQuietly(file.path);
      req.file = undefined;
      if (!(err instanceof TooManyPixelsError)) {
        // Signature valide mais non décodable : refusée (fichier potentiellement polyglotte).
        return {
          error: new HttpError(415, "UNSUPPORTED_MEDIA_TYPE", "Image illisible ou corrompue."),
          variants: null,
        };
      }
      return {
        error: new HttpError(400, "VALIDATION_ERROR", "Données invalides.", [{ path: "file", message: err.message }]),
        variants: null,
      };
    }
  }

  async function afterMulter(req: Request, res: Response, next: NextFunction): Promise<void> {
    const error = await verify(req);
    if (error) {
      next(error);
      return;
    }
    const result = await makeVariants(req);
    res.locals.uploadVariants = result.variants;
    next(result.error ?? undefined);
  }

  return (req, res, next) => {
    multerUpload(req, res, (err?: unknown) => {
      if (err) {
        next(err);
        return;
      }
      void afterMulter(req, res, next);
    });
  };
}

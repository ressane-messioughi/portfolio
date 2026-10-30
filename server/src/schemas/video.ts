import { z } from "zod";
import { AT_LEAST_ONE_FIELD, atLeastOneField } from "./common.js";
import { toStoredRef } from "./common.js";
import { isSettingsImageUrl } from "./settings.js";

// API v1.7 §6 sexies — vidéos de l'app QuickTime Player.

export const MAX_VIDEOS = 100;
export const VIDEO_TITLE_MAX = 120;
export const MAX_VIDEOS_MESSAGE = "Nombre maximal de vidéos atteint.";

const URL_ERROR = "Chemin /uploads/… ou /assets/…, ou URL https:// attendu.";

const title = z
  .string({ error: "Le titre est obligatoire." })
  .trim()
  .min(1, { error: "Le titre est obligatoire." })
  .max(VIDEO_TITLE_MAX, { error: `Le titre doit contenir au plus ${VIDEO_TITLE_MAX} caractères.` });

/** Règle U (§6 bis). */
const fileUrl = z
  .string({ error: "URL de la vidéo attendue." })
  .trim()
  .min(1, { error: "URL de la vidéo attendue." })
  .max(500, { error: "Au plus 500 caractères." })
  .refine(isSettingsImageUrl, { error: URL_ERROR }).transform(toStoredRef);

const nullableFileUrl = z
  .string({ error: "Chaîne ou null attendu." })
  .trim()
  .max(500, { error: "Au plus 500 caractères." })
  .refine((v) => v === "" || isSettingsImageUrl(v), { error: URL_ERROR })
  .transform((v) => (v === "" ? null : toStoredRef(v)))
  .nullable();

const published = z.boolean({ error: "Booléen attendu (true ou false)." });

export const createVideoBody = z.object({
  title,
  url: fileUrl,
  posterUrl: nullableFileUrl.default(null),
  published: published.default(true),
});
export type CreateVideoInput = z.infer<typeof createVideoBody>;

export const updateVideoBody = z
  .object({ title, url: fileUrl, posterUrl: nullableFileUrl, published })
  .partial()
  .refine(atLeastOneField, AT_LEAST_ONE_FIELD);
export type UpdateVideoInput = z.infer<typeof updateVideoBody>;

export const videoListQuery = z.object({
  status: z.enum(["published", "all"], { error: "Valeur attendue : published ou all." }).default("published"),
});
export type VideoListQuery = z.infer<typeof videoListQuery>;

export const videoOrderBody = z.object({
  ids: z
    .array(z.number({ error: "Identifiant invalide." }).int({ error: "Identifiant invalide." }).positive({ error: "Identifiant invalide." }), {
      error: "Liste d'identifiants attendue.",
    })
    .refine((ids) => new Set(ids).size === ids.length, { error: "La liste contient des doublons." }),
});
export type VideoOrderBody = z.infer<typeof videoOrderBody>;

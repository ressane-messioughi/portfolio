import { z } from "zod";
import { AT_LEAST_ONE_FIELD, atLeastOneField } from "./common.js";
import { toStoredRef } from "./common.js";
import { isSettingsImageUrl } from "./settings.js";

// API v1.7.1 §6 septies — bibliothèque audio de l'app Musique.

export const MAX_TRACKS = 500;
export const TRACK_TEXT_MAX = 120;
export const MAX_DURATION_SEC = 86_400;
export const MAX_TRACKS_MESSAGE = "Nombre maximal de morceaux atteint.";

const URL_ERROR = "Chemin /uploads/… ou /assets/…, ou URL https:// attendu.";

const requiredText = (label: string) =>
  z
    .string({ error: `${label} est obligatoire.` })
    .trim()
    .min(1, { error: `${label} est obligatoire.` })
    .max(TRACK_TEXT_MAX, { error: `Au plus ${TRACK_TEXT_MAX} caractères.` });

const album = z
  .string({ error: "Chaîne ou null attendu." })
  .trim()
  .max(TRACK_TEXT_MAX, { error: `Au plus ${TRACK_TEXT_MAX} caractères.` })
  .transform((v) => (v === "" ? null : v))
  .nullable();

/** Règle U (§6 bis). */
const fileUrl = z
  .string({ error: "URL du fichier audio attendue." })
  .trim()
  .min(1, { error: "URL du fichier audio attendue." })
  .max(500, { error: "Au plus 500 caractères." })
  .refine(isSettingsImageUrl, { error: URL_ERROR }).transform(toStoredRef);

const nullableFileUrl = z
  .string({ error: "Chaîne ou null attendu." })
  .trim()
  .max(500, { error: "Au plus 500 caractères." })
  .refine((v) => v === "" || isSettingsImageUrl(v), { error: URL_ERROR })
  .transform((v) => (v === "" ? null : toStoredRef(v)))
  .nullable();

const durationSec = z
  .number({ error: "Durée en secondes attendue (entier) ou null." })
  .int({ error: "Durée en secondes attendue (entier)." })
  .min(1, { error: `Durée entre 1 et ${MAX_DURATION_SEC} secondes.` })
  .max(MAX_DURATION_SEC, { error: `Durée entre 1 et ${MAX_DURATION_SEC} secondes.` })
  .nullable();

const published = z.boolean({ error: "Booléen attendu (true ou false)." });

export const createTrackBody = z.object({
  title: requiredText("Le titre"),
  artist: requiredText("L'artiste"),
  album: album.default(null),
  url: fileUrl,
  coverUrl: nullableFileUrl.default(null),
  durationSec: durationSec.default(null),
  published: published.default(true),
});
export type CreateTrackInput = z.infer<typeof createTrackBody>;

export const updateTrackBody = z
  .object({
    title: requiredText("Le titre"),
    artist: requiredText("L'artiste"),
    album,
    url: fileUrl,
    coverUrl: nullableFileUrl,
    durationSec,
    published,
  })
  .partial()
  .refine(atLeastOneField, AT_LEAST_ONE_FIELD);
export type UpdateTrackInput = z.infer<typeof updateTrackBody>;

export const trackListQuery = z.object({
  status: z.enum(["published", "all"], { error: "Valeur attendue : published ou all." }).default("published"),
});
export type TrackListQuery = z.infer<typeof trackListQuery>;

export const trackOrderBody = z.object({
  ids: z
    .array(z.number({ error: "Identifiant invalide." }).int({ error: "Identifiant invalide." }).positive({ error: "Identifiant invalide." }), {
      error: "Liste d'identifiants attendue.",
    })
    .refine((ids) => new Set(ids).size === ids.length, { error: "La liste contient des doublons." }),
});
export type TrackOrderBody = z.infer<typeof trackOrderBody>;

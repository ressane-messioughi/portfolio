import { z } from "zod";
import { AT_LEAST_ONE_FIELD, atLeastOneField, toStoredRef } from "./common.js";
import { isSettingsImageUrl } from "./settings.js";

// API v1.11 §6 quattuordecies — repères de l'app Plans.

export const MAX_PLACES = 200;
export const MAX_PLACES_MESSAGE = "Nombre maximal de repères atteint.";
export const PLACE_CATEGORIES = ["home", "work", "experience", "education", "other"] as const;
export type PlaceCategory = (typeof PLACE_CATEGORIES)[number];
export const PLACE_PRECISIONS = ["exact", "street", "city", "region"] as const;
export type PlacePrecision = (typeof PLACE_PRECISIONS)[number];
/** Décimales conservées dans les réponses anonymes (vie privée : jamais de valeur exacte au public). */
export const PRECISION_DECIMALS: Record<PlacePrecision, number> = { exact: 5, street: 3, city: 1, region: 0 };
/** Icône lucide par défaut selon la catégorie. */
export const DEFAULT_PLACE_ICONS: Record<PlaceCategory, string> = {
  home: "house",
  work: "briefcase",
  experience: "building-2",
  education: "graduation-cap",
  other: "map-pin",
};
export const DEFAULT_PLACE_COLOR = "#FF9500";

const title = z
  .string({ error: "Le titre est obligatoire." })
  .trim()
  .min(1, { error: "Le titre est obligatoire." })
  .max(80, { error: "Au plus 80 caractères." });
const category = z.enum(PLACE_CATEGORIES, { error: `Catégorie attendue : ${PLACE_CATEGORIES.join(", ")}.` });
const icon = z
  .string({ error: "Nom d'icône attendu." })
  .trim()
  .regex(/^[a-z0-9-]{1,40}$/, { error: "Nom d'icône : 1 à 40 minuscules, chiffres ou tirets." });
const color = z
  .string({ error: "Couleur attendue (#RRGGBB)." })
  .trim()
  .regex(/^#[0-9a-fA-F]{6}$/, { error: "Couleur attendue (#RRGGBB)." });
const description = z.string({ error: "Texte attendu." }).trim().max(2000, { error: "Au plus 2000 caractères." });
const url = z
  .string({ error: "URL ou null attendu." })
  .trim()
  .max(500, { error: "Au plus 500 caractères." })
  .refine((v) => {
    if (v === "") return true;
    try {
      return new URL(v).protocol === "https:";
    } catch {
      return false;
    }
  }, { error: "URL https:// attendue." })
  .transform((v) => (v === "" ? null : v))
  .nullable();
/** Règle U (§6 bis). */
const imageUrl = z
  .string({ error: "Chaîne ou null attendu." })
  .trim()
  .max(500, { error: "Au plus 500 caractères." })
  .refine((v) => v === "" || isSettingsImageUrl(v), { error: "Chemin /uploads/… ou /assets/…, ou URL https:// attendu." })
  .transform((v) => (v === "" ? null : toStoredRef(v)))
  .nullable();
const published = z.boolean({ error: "Booléen attendu (true ou false)." });
const coord = (min: number, max: number, name: string) =>
  z
    .number({ error: `${name} attendue (${min} à ${max}).` })
    .min(min, { error: `${name} entre ${min} et ${max}.` })
    .max(max, { error: `${name} entre ${min} et ${max}.` });
const lat = coord(-90, 90, "Latitude");
const lng = coord(-180, 180, "Longitude");
const precision = z.enum(PLACE_PRECISIONS, { error: `Précision attendue : ${PLACE_PRECISIONS.join(", ")}.` });

/** `icon` omis → défaut selon la catégorie (service) ; `precision` défaut "exact" pour toutes les catégories (v1.11 révisée). */
export const createPlaceBody = z.object({
  title,
  category: category.default("other"),
  icon: icon.optional(),
  color: color.default(DEFAULT_PLACE_COLOR),
  description: description.default(""),
  url: url.default(null),
  imageUrl: imageUrl.default(null),
  published: published.default(false),
  lat,
  lng,
  precision: precision.default("exact"),
});
export type CreatePlaceInput = z.infer<typeof createPlaceBody>;

export const updatePlaceBody = z
  .object({ title, category, icon, color, description, url, imageUrl, published, lat, lng, precision })
  .partial()
  .refine(atLeastOneField, AT_LEAST_ONE_FIELD);
export type UpdatePlaceInput = z.infer<typeof updatePlaceBody>;

export const placeListQuery = z.object({
  status: z.enum(["published", "all"], { error: "Valeur attendue : published ou all." }).default("published"),
});
export type PlaceListQuery = z.infer<typeof placeListQuery>;

export const idOrderBody = z.object({
  ids: z
    .array(z.number({ error: "Identifiant invalide." }).int({ error: "Identifiant invalide." }).positive({ error: "Identifiant invalide." }), {
      error: "Liste d'identifiants attendue.",
    })
    .refine((ids) => new Set(ids).size === ids.length, { error: "La liste contient des doublons." }),
});
export type IdOrderBody = z.infer<typeof idOrderBody>;

/** Arrondi public : Math.round(x · 10^n) / 10^n (n = 5, 3, 1, 0). */
export function roundCoord(value: number, p: PlacePrecision): number {
  const f = 10 ** PRECISION_DECIMALS[p];
  const r = Math.round(value * f) / f;
  return Object.is(r, -0) ? 0 : r;
}

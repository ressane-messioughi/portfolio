import { z } from "zod";
import { SLUG_MAX_LENGTH, SLUG_PATTERN } from "../utils/slugify.js";

// Messages d'erreur zod par défaut en français.
z.config(z.locales.fr());

const emptyToNull = (value: string): string | null => (value === "" ? null : value);

export function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

const PATH_BASE = "https://x.invalid";

/**
 * v1.9 (audit S-06) : chemin interne normalisé, ou null s'il est refusé. Refus de "//hote", "\\", "%2f", "%5c" et de
 * tout segment "." ou ".." (y compris encodé, ex. "%2e%2e") ; le pathname WHATWG doit commencer par /uploads/ ou
 * /assets/. La valeur stockée est ce pathname (query et fragment retirés).
 */
export function normalizeSitePath(value: string): string | null {
  if (!value.startsWith("/") || value.startsWith("//") || value.includes("\\") || /%(2f|5c)/i.test(value)) return null;
  let decoded: string;
  try {
    decoded = decodeURIComponent(value.split(/[?#]/)[0]!);
  } catch {
    return null;
  }
  if (decoded.includes("\\") || decoded.split("/").some((seg) => seg === "." || seg === "..")) return null;
  let url: URL;
  try {
    url = new URL(value, PATH_BASE);
  } catch {
    return null;
  }
  if (url.origin !== PATH_BASE) return null;
  return url.pathname.startsWith("/uploads/") || url.pathname.startsWith("/assets/") ? url.pathname : null;
}

export const isSafeSitePath = (value: string): boolean => normalizeSitePath(value) !== null;

/** Valeur stockée : chemin interne normalisé, URL externe inchangée. */
export const toStoredRef = (value: string): string => (value.startsWith("/") ? (normalizeSitePath(value) ?? value) : value);

/** URL http(s) ou chemin interne (/uploads/…, /assets/…) normalisable. */
export function isImageRef(value: string): boolean {
  if (value.startsWith("/")) return isSafeSitePath(value);
  return isHttpUrl(value);
}

export function isRealDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

const isEmail = (value: string): boolean => z.email().safeParse(value).success;

/**
 * S-22 / S-27 (R-73) : caractères de contrôle (sauf tabulation, saut de ligne, retour chariot) et contrôles
 * bidirectionnels (LRM, RLM, LRE…RLO, LRI…PDI) retirés des textes saisis : aucune inversion d'affichage possible.
 */
// eslint-disable-next-line no-control-regex
export const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u200E\u200F\u202A-\u202E\u2066-\u2069]/g;
export const stripControl = (value: string): string => value.replace(CONTROL_CHARS, "");
/** Avant zod : chaîne nettoyée, toute autre valeur inchangée (le type est vérifié ensuite). */
const cleaned = (value: unknown): unknown => (typeof value === "string" ? stripControl(value) : value);

/** Chaîne trimée, bornée, sans caractère de contrôle ni bidi. */
export const text = (min: number, max: number) =>
  z.preprocess(
    cleaned,
    z
      .string()
      .trim()
      .min(min, { error: min === 1 ? "Ce champ est obligatoire." : `Au moins ${min} caractères.` })
      .max(max, { error: `Au plus ${max} caractères.` }),
  );

/** Texte sur une ligne : CR/LF/tabulations → une espace, puis même nettoyage que `text()`. */
export const toSingleLine = (value: string): string => stripControl(value.replace(/[\r\n\t]+/g, " "));
const cleanedLine = (value: unknown): unknown => (typeof value === "string" ? toSingleLine(value) : value);

/** S-27 : titre, nom, libellé… sur une seule ligne. */
export const lineText = (min: number, max: number) =>
  z.preprocess(
    cleanedLine,
    z
      .string()
      .trim()
      .min(min, { error: min === 1 ? "Ce champ est obligatoire." : `Au moins ${min} caractères.` })
      .max(max, { error: `Au plus ${max} caractères.` }),
  );
export const nullableLineText = (max: number) =>
  z.preprocess(cleanedLine, z.string().trim().max(max, { error: `Au plus ${max} caractères.` }).transform(emptyToNull).nullable());

/** Chaîne facultative : "" → null (même nettoyage). */
export const nullableText = (max: number) =>
  z.preprocess(cleaned, z.string().trim().max(max, { error: `Au plus ${max} caractères.` }).transform(emptyToNull).nullable());

export const email = z
  .string()
  .trim()
  .max(254, { error: "Au plus 254 caractères." })
  .refine(isEmail, { error: "Adresse e-mail invalide." });

export const nullableEmail = z
  .string()
  .trim()
  .max(254, { error: "Au plus 254 caractères." })
  .refine((v) => v === "" || isEmail(v), { error: "Adresse e-mail invalide." })
  .transform(emptyToNull)
  .nullable();

export const nullableHttpUrl = z
  .string()
  .trim()
  .max(500, { error: "Au plus 500 caractères." })
  .refine((v) => v === "" || isHttpUrl(v), { error: "URL http(s) invalide." })
  .transform(emptyToNull)
  .nullable();

const IMAGE_REF_ERROR = "URL http(s) ou chemin /uploads/… ou /assets/… attendu.";

export const imageRef = z
  .string()
  .trim()
  .min(1, { error: "Ce champ est obligatoire." })
  .max(500, { error: "Au plus 500 caractères." })
  .refine(isImageRef, { error: IMAGE_REF_ERROR })
  .transform(toStoredRef);

export const nullableImageRef = z
  .string()
  .trim()
  .max(500, { error: "Au plus 500 caractères." })
  .refine((v) => v === "" || isImageRef(v), { error: IMAGE_REF_ERROR })
  .transform((v) => emptyToNull(toStoredRef(v)))
  .nullable();

export const slug = z
  .string()
  .trim()
  .min(1, { error: "Ce champ est obligatoire." })
  .max(SLUG_MAX_LENGTH, { error: `Au plus ${SLUG_MAX_LENGTH} caractères.` })
  .regex(SLUG_PATTERN, { error: "Slug invalide : minuscules, chiffres et tirets uniquement." });

export const nullableDate = z
  .string()
  .trim()
  .refine((v) => v === "" || isRealDate(v), { error: "Date invalide (format AAAA-MM-JJ)." })
  .transform(emptyToNull)
  .nullable();

export const nullableIsoDateTime = z
  .string()
  .trim()
  .refine((v) => v === "" || (/^\d{4}-\d{2}-\d{2}T/.test(v) && !Number.isNaN(Date.parse(v))), {
    error: "Date-heure ISO 8601 invalide.",
  })
  .transform((v) => (v === "" ? null : new Date(v).toISOString()))
  .nullable();

/** Tableau de chaînes trimées, doublons retirés (ordre de saisie conservé). */
export const uniqueStrings = (opts: { maxItems: number; min: number; max: number; lowercase?: boolean }) =>
  z
    .array(text(opts.min, opts.max))
    .max(opts.maxItems, { error: `Au plus ${opts.maxItems} éléments.` })
    .transform((items) => [...new Set(opts.lowercase ? items.map((i) => i.toLowerCase()) : items)]);

/** Booléen de query string : "true" / "false". */
export const queryBoolean = z
  .enum(["true", "false", "1", "0"], { error: "Valeur attendue : true ou false." })
  .transform((v) => v === "true" || v === "1");

export const idParams = z.object({
  id: z.coerce
    .number({ error: "Identifiant invalide." })
    .int({ error: "Identifiant invalide." })
    .positive({ error: "Identifiant invalide." }),
});
export type IdParams = z.infer<typeof idParams>;

export const slugParams = z.object({ slug: z.string().min(1).max(200) });
export type SlugParams = z.infer<typeof slugParams>;

export const pagination = (defaultLimit: number, maxLimit: number) => ({
  page: z.coerce
    .number({ error: "Entier ≥ 1 attendu." })
    .int({ error: "Entier ≥ 1 attendu." })
    .min(1, { error: "Entier ≥ 1 attendu." })
    .default(1),
  limit: z.coerce
    .number({ error: `Entier entre 1 et ${maxLimit} attendu.` })
    .int({ error: `Entier entre 1 et ${maxLimit} attendu.` })
    .min(1, { error: `Entier entre 1 et ${maxLimit} attendu.` })
    .max(maxLimit, { error: `Entier entre 1 et ${maxLimit} attendu.` })
    .default(defaultLimit),
});

export const searchQuery = text(1, 100);

/** PATCH : au moins un champ reconnu. */
export const atLeastOneField = <T extends Record<string, unknown>>(value: T): boolean =>
  Object.values(value).some((v) => v !== undefined);
export const AT_LEAST_ONE_FIELD = { error: "Au moins un champ à modifier est requis." } as const;

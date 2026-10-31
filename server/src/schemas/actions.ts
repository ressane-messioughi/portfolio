import { z } from "zod";
import { isSafeSitePath, toStoredRef } from "./common.js";
import { SCENE_PATTERN } from "./settings.js";

// API v1.10 §6 quater / §6 decies — schéma UNIQUE des actions, partagé par les commandes Terminal et les easter eggs.
// Une action est une DONNÉE interprétée par le client : aucune exécution serveur.

export const APP_ID_PATTERN = /^[a-z][a-z0-9-]{0,30}$/;
/** v1.7 : opérations `system`, exécutées uniquement par le client. */
export const SYSTEM_OPS = ["fullscreen", "login", "logout", "theme-toggle", "lock"] as const;
/** v1.7.2 : effets visuels, exécutés uniquement par le client. */
export const EFFECTS = ["confetti", "matrix", "shake", "invert", "rainbow", "crt", "party"] as const;
/** v1.8 : lecteur audio global, piloté uniquement par le client. */
export const MUSIC_OPS = ["play", "pause", "toggle", "next", "prev", "stop"] as const;
export const MUSIC_TRACK_MAX = 120;
export const EFFECT_MIN_MS = 500;
export const EFFECT_MAX_MS = 15_000;
/** v1.7.2 : jetons d'arguments de `open-url.url` (remplacés par le client). */
const URL_TOKENS = /\{(?:args|1|2)\}/g;
export const MAX_SEQUENCE_STEPS = 10;
export const MAX_PRINT_LINES = 200;
export const MAX_PRINT_LINE_LENGTH = 500;
export const MAX_PRINT_TOTAL = 20_000;

function isHttpsUrl(value: string): boolean {
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}

// Les lignes de `print` ne sont PAS trim()ées : l'indentation et l'alignement font partie du texte affiché.
const printLine = z
  .string({ error: "Ligne de texte attendue." })
  .max(MAX_PRINT_LINE_LENGTH, { error: `Au plus ${MAX_PRINT_LINE_LENGTH} caractères par ligne.` });

const printAction = z.object({
  type: z.literal("print"),
  lines: z
    .array(printLine, { error: "Liste de lignes attendue." })
    .min(1, { error: "Au moins une ligne." })
    .max(MAX_PRINT_LINES, { error: `Au plus ${MAX_PRINT_LINES} lignes.` })
    .refine((lines) => lines.reduce((n, l) => n + l.length, 0) <= MAX_PRINT_TOTAL, {
      error: `Au plus ${MAX_PRINT_TOTAL} caractères au total.`,
    }),
});

const openAppAction = z.object({
  type: z.literal("open-app"),
  appId: z
    .string({ error: "Identifiant d'application attendu." })
    .trim()
    .regex(APP_ID_PATTERN, { error: "Identifiant d'application invalide." }),
});

const openUrlAction = z.object({
  type: z.literal("open-url"),
  url: z
    .string({ error: "URL attendue." })
    .trim()
    .max(500, { error: "Au plus 500 caractères." })
    // v1.7.2 : URL validée après remplacement des jetons {args}, {1}, {2} par « x » ; stockée telle quelle.
    .refine((v) => isHttpsUrl(v.replace(URL_TOKENS, "x")), { error: "URL https:// attendue." }),
  // v1.7 : true = Safari interne, sinon nouvel onglet ; absent (commande existante) = false.
  inSafari: z.boolean({ error: "Booléen attendu (true ou false)." }).default(false),
});

const systemAction = z.object({
  type: z.literal("system"),
  op: z.enum(SYSTEM_OPS, { error: `Opération attendue : ${SYSTEM_OPS.join(", ")}.` }),
});

const effectAction = z.object({
  type: z.literal("effect"),
  effect: z.enum(EFFECTS, { error: `Effet attendu : ${EFFECTS.join(", ")}.` }),
  durationMs: z
    .number({ error: "Durée en millisecondes attendue (entier)." })
    .int({ error: "Durée en millisecondes attendue (entier)." })
    .min(EFFECT_MIN_MS, { error: `Durée entre ${EFFECT_MIN_MS} et ${EFFECT_MAX_MS} ms.` })
    .max(EFFECT_MAX_MS, { error: `Durée entre ${EFFECT_MIN_MS} et ${EFFECT_MAX_MS} ms.` })
    .optional(),
});

// `track` : texte de recherche (jetons {args}, {1}, {2} admis, résolus par le client), stocké tel quel.
const musicAction = z.object({
  type: z.literal("music"),
  op: z.enum(MUSIC_OPS, { error: `Opération attendue : ${MUSIC_OPS.join(", ")}.` }),
  track: z
    .string({ error: "Texte attendu." })
    .trim()
    .min(1, { error: "Le morceau ne peut pas être vide." })
    .max(MUSIC_TRACK_MAX, { error: `Au plus ${MUSIC_TRACK_MAX} caractères.` })
    .optional(),
});

// --- v1.10 : actions partagées Terminal + easter eggs (client uniquement ; textes rendus comme texte) ---

export const RAIN_STYLES = ["confetti", "emoji"] as const;
export const WALLPAPER_ACTION_MODES = ["scene", "image", "video"] as const;
export const SPLASH_THEMES = ["dark", "light", "accent"] as const;
export const RAIN_MAX_EMOJI = 10;
export const RAIN_EMOJI_MAX_CHARS = 8;

/** Entier borné, message unique. */
const intBetween = (min: number, max: number, unit = "") =>
  z
    .number({ error: `Entier attendu (${min} à ${max}${unit}).` })
    .int({ error: `Entier attendu (${min} à ${max}${unit}).` })
    .min(min, { error: `Valeur entre ${min} et ${max}${unit}.` })
    .max(max, { error: `Valeur entre ${min} et ${max}${unit}.` });

const boundedText = (min: number, max: number, label = "Ce champ") =>
  z
    .string({ error: "Texte attendu." })
    .trim()
    .min(min, { error: `${label} est obligatoire.` })
    .max(max, { error: `Au plus ${max} caractères.` });

/** R-05 : fichier du site seulement (chemin /uploads/… ou /assets/… normalisé, 500 caractères au plus), jamais https://. */
const fileUrl = z
  .string({ error: "URL attendue." })
  .trim()
  .max(500, { error: "Au plus 500 caractères." })
  .refine(isSafeSitePath, { error: "Fichier du site attendu (chemin /uploads/… ou /assets/…)." })
  .transform(toStoredRef);

/** Nombre de caractères perçus (code points) : un emoji simple compte pour 1. */
const charCount = (v: string): number => [...v].length;

const rainAction = z
  .object({
    type: z.literal("rain"),
    style: z.enum(RAIN_STYLES, { error: "Style attendu : confetti ou emoji." }),
    emoji: z
      .array(
        z
          .string({ error: "Emoji attendu." })
          .trim()
          .refine((v) => charCount(v) >= 1 && charCount(v) <= RAIN_EMOJI_MAX_CHARS, {
            error: `Entre 1 et ${RAIN_EMOJI_MAX_CHARS} caractères par emoji.`,
          }),
        { error: "Liste d'emoji attendue." },
      )
      .max(RAIN_MAX_EMOJI, { error: `Au plus ${RAIN_MAX_EMOJI} emoji.` })
      .default([]),
    durationMs: intBetween(500, 15_000, " ms"),
  })
  .refine((a) => a.style !== "emoji" || a.emoji.length >= 1, { error: "Au moins un emoji pour le style emoji.", path: ["emoji"] });

const notifyAction = z.object({
  type: z.literal("notify"),
  title: boundedText(1, 60, "Le titre"),
  body: z.string({ error: "Texte attendu." }).trim().max(200, { error: "Au plus 200 caractères." }).default(""),
  iconUrl: fileUrl.nullable().default(null),
  durationMs: intBetween(2000, 15_000, " ms").default(5000),
});

const wallpaperAction = z
  .object({
    type: z.literal("wallpaper"),
    mode: z.enum(WALLPAPER_ACTION_MODES, { error: "Mode attendu : scene, image ou video." }),
    scene: z
      .string({ error: "Scène attendue." })
      .trim()
      .regex(SCENE_PATTERN, { error: "Identifiant de scène invalide." })
      .nullable()
      .default(null),
    url: fileUrl.nullable().default(null),
    durationMs: intBetween(1000, 600_000, " ms").nullable().default(null),
  })
  .refine((a) => a.mode !== "scene" || a.scene !== null, { error: "Choisissez une scène.", path: ["scene"] })
  .refine((a) => a.mode === "scene" || a.url !== null, { error: "Choisissez un fichier (image ou vidéo).", path: ["url"] });

const soundAction = z.object({
  type: z.literal("sound"),
  url: fileUrl,
  volume: z
    .number({ error: "Volume attendu (0 à 1)." })
    .min(0, { error: "Volume entre 0 et 1." })
    .max(1, { error: "Volume entre 0 et 1." })
    .default(1),
});

const splashAction = z.object({
  type: z.literal("splash"),
  title: boundedText(1, 80, "Le titre"),
  text: z.string({ error: "Texte attendu." }).trim().max(500, { error: "Au plus 500 caractères." }).default(""),
  theme: z.enum(SPLASH_THEMES, { error: "Thème attendu : dark, light ou accent." }).default("dark"),
  durationMs: intBetween(1000, 30_000, " ms").nullable().default(null),
});

/** v1.13 : ouvre un fichier du site (PDF ou image) dans Aperçu. */
const openFileAction = z.object({
  type: z.literal("open-file"),
  url: fileUrl,
});

/** v1.11 : révèle un indice (inconnu ou non publié → ignorée par le client). */
const hintAction = z.object({
  type: z.literal("hint"),
  hintId: z
    .number({ error: "Identifiant d'indice attendu." })
    .int({ error: "Identifiant d'indice attendu." })
    .positive({ error: "Identifiant d'indice attendu." }),
});

const LEAF_TYPES = "print, open-app, open-url, open-file, system, effect, music, rain, notify, wallpaper, sound, splash ou hint";
const ACTION_TYPE_ERROR = `Type d'action attendu : ${LEAF_TYPES.replace(" ou ", ", ")} ou sequence.`;
const LEAF_TYPE_ERROR = `Étape attendue : ${LEAF_TYPES} (pas de séquence imbriquée).`;

const LEAF_ACTIONS = [
  printAction,
  openAppAction,
  openUrlAction,
  openFileAction,
  systemAction,
  effectAction,
  musicAction,
  rainAction,
  notifyAction,
  wallpaperAction,
  soundAction,
  splashAction,
  hintAction,
] as const;

/** `TerminalLeafAction` (API §6 quater) : étapes de `sequence` et des easter eggs. */
export const leafAction = z.discriminatedUnion("type", [...LEAF_ACTIONS], {
  error: LEAF_TYPE_ERROR,
});
export type TerminalLeafAction = z.infer<typeof leafAction>;

const sequenceAction = z.object({
  type: z.literal("sequence"),
  steps: z
    .array(leafAction, { error: "Liste d'étapes attendue." })
    .min(1, { error: "Au moins une étape." })
    .max(MAX_SEQUENCE_STEPS, { error: `Au plus ${MAX_SEQUENCE_STEPS} étapes.` }),
});

export const terminalAction = z.discriminatedUnion("type", [...LEAF_ACTIONS, sequenceAction], {
  error: ACTION_TYPE_ERROR,
});
export type TerminalAction = z.infer<typeof terminalAction>;


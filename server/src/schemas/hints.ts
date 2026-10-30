import { z } from "zod";
import { AT_LEAST_ONE_FIELD, atLeastOneField } from "./common.js";

// API v1.11 §6 quattuordecies — indices Fibonacci.

export const HINT_INDEX_MAX = 30;
export const MAX_HINTS = 30;
export const MAX_HINTS_MESSAGE = "Nombre maximal d'indices atteint.";
export const HINT_VALUE_MAX = 1_000_000_000;
/** Tout sauf la barre de menus (v1.11 révisée). */
export const HINT_LOCATIONS = [
  "boot", "desktop", "dock", "terminal", "maps", "earth", "skull", "wallpaper", "about", "cv", "projects", "blog", "safari",
  "spotlight", "assistant", "notes", "music", "quicktime", "games",
] as const;
export type HintLocation = (typeof HINT_LOCATIONS)[number];

/** F(1) = F(2) = 1 : valeur proposée par l'Admin (et défaut si `value` est omise). */
export function fibonacci(n: number): number {
  let a = 0;
  let b = 1;
  for (let i = 0; i < n; i++) [a, b] = [b, a + b];
  return a;
}

const index = z
  .number({ error: `Rang attendu (1 à ${HINT_INDEX_MAX}).` })
  .int({ error: `Rang attendu (1 à ${HINT_INDEX_MAX}).` })
  .min(1, { error: `Rang entre 1 et ${HINT_INDEX_MAX}.` })
  .max(HINT_INDEX_MAX, { error: `Rang entre 1 et ${HINT_INDEX_MAX}.` });
const text = z
  .string({ error: "Le texte est obligatoire." })
  .trim()
  .min(1, { error: "Le texte est obligatoire." })
  .max(200, { error: "Au plus 200 caractères." });
const value = z
  .number({ error: `Entier attendu (0 à ${HINT_VALUE_MAX}).` })
  .int({ error: `Entier attendu (0 à ${HINT_VALUE_MAX}).` })
  .min(0, { error: `Valeur entre 0 et ${HINT_VALUE_MAX}.` })
  .max(HINT_VALUE_MAX, { error: `Valeur entre 0 et ${HINT_VALUE_MAX}.` });
const location = z.enum(HINT_LOCATIONS, { error: `Emplacement attendu : ${HINT_LOCATIONS.join(", ")}.` });
const published = z.boolean({ error: "Booléen attendu (true ou false)." });

/** `value` libre (0..1e9) ; omise → F(index). */
export const createHintBody = z.object({ index, value: value.optional(), text, location, published: published.default(false) });
export type CreateHintInput = z.infer<typeof createHintBody>;

export const updateHintBody = z.object({ index, value, text, location, published }).partial().refine(atLeastOneField, AT_LEAST_ONE_FIELD);
export type UpdateHintInput = z.infer<typeof updateHintBody>;

export const hintListQuery = z.object({
  status: z.enum(["published", "all"], { error: "Valeur attendue : published ou all." }).default("published"),
});
export type HintListQuery = z.infer<typeof hintListQuery>;

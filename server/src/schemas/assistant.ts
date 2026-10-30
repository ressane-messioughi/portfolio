import { z } from "zod";
import { AT_LEAST_ONE_FIELD, atLeastOneField } from "./common.js";

// API v1.11 §6 quattuordecies — Q&R de l'assistant « Ressane Code » (aucun LLM).

export const MAX_ASSISTANT_QA = 300;
export const MAX_ASSISTANT_QA_MESSAGE = "Nombre maximal de questions atteint.";
export const ASSISTANT_TAG = /^[a-z0-9-]{1,30}$/;

const line = (what: string) =>
  z
    .string({ error: `${what} attendue.` })
    .trim()
    .min(1, { error: `${what} obligatoire.` })
    .max(200, { error: "Au plus 200 caractères." });
const question = line("La question");
const variants = z.array(line("La variante"), { error: "Liste de variantes attendue." }).max(20, { error: "Au plus 20 variantes." });
const answer = z
  .string({ error: "La réponse est obligatoire." })
  .trim()
  .min(1, { error: "La réponse est obligatoire." })
  .max(5000, { error: "Au plus 5000 caractères." });
const tags = z
  .array(z.string({ error: "Étiquette attendue." }).trim().regex(ASSISTANT_TAG, { error: "Étiquette : 1 à 30 minuscules, chiffres ou tirets." }), {
    error: "Liste d'étiquettes attendue.",
  })
  .max(10, { error: "Au plus 10 étiquettes." })
  .transform((list) => [...new Set(list)]);
const published = z.boolean({ error: "Booléen attendu (true ou false)." });

export const createQaBody = z.object({ question, variants: variants.default([]), answer, tags: tags.default([]), published: published.default(true) });
export type CreateQaInput = z.infer<typeof createQaBody>;

export const updateQaBody = z.object({ question, variants, answer, tags, published }).partial().refine(atLeastOneField, AT_LEAST_ONE_FIELD);
export type UpdateQaInput = z.infer<typeof updateQaBody>;

export const qaListQuery = z.object({
  status: z.enum(["published", "all"], { error: "Valeur attendue : published ou all." }).default("published"),
});
export type QaListQuery = z.infer<typeof qaListQuery>;

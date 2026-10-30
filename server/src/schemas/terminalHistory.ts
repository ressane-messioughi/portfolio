import { z } from "zod";
import { isRealDate, pagination, queryBoolean } from "./common.js";

// API v1.8 §6 octies — historique des commandes Terminal (aucune IP ni user-agent).

export const HISTORY_INPUT_MAX = 200;
export const HISTORY_RETENTION_DAYS = 90;

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const createHistoryBody = z.object({
  input: z
    .string({ error: "Saisie attendue." })
    .min(1, { error: "Saisie attendue." })
    .max(2000, { error: "Au plus 2000 caractères." })
    .transform((v) => v.slice(0, HISTORY_INPUT_MAX)),
  resolved: z
    .string({ error: "Nom de commande ou null attendu." })
    .trim()
    .max(64, { error: "Au plus 64 caractères." })
    .transform((v) => (v === "" ? null : v))
    .nullable(),
  sessionId: z.string({ error: "Identifiant de session attendu." }).trim().regex(UUID_V4, { error: "UUID v4 attendu." }).transform((v) => v.toLowerCase()),
});
export type CreateHistoryInput = z.infer<typeof createHistoryBody>;

const date = z
  .string({ error: "Date attendue (AAAA-MM-JJ)." })
  .refine(isRealDate, { error: "Date attendue (AAAA-MM-JJ)." });

const range = {
  from: date.optional(),
  to: date.optional(),
};

const rangeOrder = <T extends { from?: string | undefined; to?: string | undefined }>(v: T) =>
  !v.from || !v.to || v.from <= v.to;
const RANGE_ERROR = { error: "La date de début doit précéder la date de fin.", path: ["to"] };

const filters = {
  q: z.string({ error: "Texte attendu." }).trim().max(200, { error: "Au plus 200 caractères." }).optional(),
  ...range,
  unknown: queryBoolean.optional(),
};

export const historyListQuery = z.object({ ...pagination(50, 100), ...filters }).refine(rangeOrder, RANGE_ERROR);
export type HistoryListQuery = z.infer<typeof historyListQuery>;

export const historyCsvQuery = z.object(filters).refine(rangeOrder, RANGE_ERROR);
export type HistoryFilters = z.infer<typeof historyCsvQuery>;

export const historyDeleteQuery = z
  .object({ ...range, all: queryBoolean.optional() })
  .refine(rangeOrder, RANGE_ERROR)
  .refine((v) => v.all === true || v.from !== undefined || v.to !== undefined, {
    error: "Précisez une plage (from et/ou to) ou all=true.",
    path: [""],
  });
export type HistoryDeleteQuery = z.infer<typeof historyDeleteQuery>;

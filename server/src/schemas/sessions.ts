import { z } from "zod";
import { isRealDate, pagination, queryBoolean } from "./common.js";
import { VISIT_LAYOUTS } from "./visits.js";

// API v1.10 §6 duodecies — sessions (admin) et replay.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const sessionIdParams = z.object({
  sessionId: z.string().regex(UUID, { error: "Identifiant de session invalide." }).transform((v) => v.toLowerCase()),
});
export type SessionIdParams = z.infer<typeof sessionIdParams>;

const date = z.string({ error: "Date attendue (AAAA-MM-JJ)." }).refine(isRealDate, { error: "Date attendue (AAAA-MM-JJ)." });
export const sessionListQuery = z
  .object({
    ...pagination(50, 100),
    from: date.optional(),
    to: date.optional(),
    layout: z.enum(VISIT_LAYOUTS, { error: "Valeur attendue : desktop, ipad ou iphone." }).optional(),
    hasReplay: queryBoolean.optional(),
    q: z.string({ error: "Texte attendu." }).trim().toLowerCase().max(36, { error: "Au plus 36 caractères." }).optional(),
  })
  .refine((v) => !v.from || !v.to || v.from <= v.to, { error: "La date de début doit précéder la date de fin.", path: ["to"] });
export type SessionListQuery = z.infer<typeof sessionListQuery>;

/** `seq` : entier 0..9999 (chaîne de chiffres uniquement). */
export const chunkQuery = z.object({
  seq: z
    .string({ error: "Numéro de chunk attendu (0 à 9999)." })
    .regex(/^\d{1,4}$/, { error: "Numéro de chunk attendu (0 à 9999)." })
    .transform(Number),
});
export type ChunkQuery = z.infer<typeof chunkQuery>;

export const replayQuery = z.object({
  fromSeq: z.coerce
    .number({ error: "Entier attendu (0 à 9999)." })
    .int({ error: "Entier attendu (0 à 9999)." })
    .min(0, { error: "Entier attendu (0 à 9999)." })
    .max(9999, { error: "Entier attendu (0 à 9999)." })
    .default(0),
});
export type ReplayQuery = z.infer<typeof replayQuery>;

import { z } from "zod";
import { AT_LEAST_ONE_FIELD, atLeastOneField, lineText, nullableLineText } from "./common.js";
import { isMediaUrl } from "./blocks.js";
import { isLinkedinUrl } from "./recommendations.js";

// API v1.12 §6 quindecies — connexions du menu Wi-Fi (saisie manuelle).

export const MAX_CONNECTIONS = 100;
export const MAX_CONNECTIONS_MESSAGE = `Nombre maximal de connexions atteint (${MAX_CONNECTIONS}).`;

/** R-59 : photo téléversée uniquement, `MediaUrl` "/uploads/…" (regex R-54) ; toute URL externe refusée. */
export const isPhotoUrl = (value: string): boolean => value.startsWith("/uploads/") && isMediaUrl(value);

const PHOTO_ERROR = "Photo téléversée attendue (chemin /uploads/…) ; les URL externes sont refusées.";
const photoUrl = z
  .string({ error: "URL ou null attendu." })
  .trim()
  .max(500, { error: "Au plus 500 caractères." })
  .refine((v) => v === "" || isPhotoUrl(v), { error: PHOTO_ERROR })
  .transform((v) => (v === "" ? null : v))
  .nullable();

const connectionFields = {
  firstName: lineText(1, 60),
  lastName: lineText(1, 60),
  role: nullableLineText(120),
  photoUrl,
  linkedinUrl: z
    .string({ error: "URL LinkedIn attendue." })
    .trim()
    .min(1, { error: "Ce champ est obligatoire." })
    .max(500, { error: "Au plus 500 caractères." })
    .refine(isLinkedinUrl, { error: "URL https://…linkedin.com/… attendue." }),
  signal: z.literal([1, 2, 3], { error: "Signal attendu : 1, 2 ou 3." }),
};

export const createConnectionBody = z.object({
  firstName: connectionFields.firstName,
  lastName: connectionFields.lastName,
  role: connectionFields.role.default(null),
  photoUrl: connectionFields.photoUrl.default(null),
  linkedinUrl: connectionFields.linkedinUrl,
  signal: connectionFields.signal.default(3),
});
export type CreateConnectionInput = z.infer<typeof createConnectionBody>;

export const updateConnectionBody = z.object(connectionFields).partial().refine(atLeastOneField, AT_LEAST_ONE_FIELD);
export type UpdateConnectionInput = z.infer<typeof updateConnectionBody>;

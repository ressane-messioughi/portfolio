import { z } from "zod";
import { toSingleLine } from "./common.js";

// API v1.12 §6 quindecies — messages vocaux (champs texte du multipart).

export const VOICE_THANKS = "Merci ! Votre message vocal a bien été envoyé.";
export const VOICE_MAX_BYTES = 2 * 1024 * 1024;
export const VOICE_MAX_UNREAD = 50;
export const VOICE_QUOTA_BYTES = 200 * 1024 * 1024;
/** R-68 : version du libellé de consentement (CONTENT §16) ; à incrémenter si le texte change. */
export const VOICE_CONSENT_VERSION = 1;
export const VOICE_CONSENT_MESSAGE = "Cochez la case de consentement pour envoyer votre message vocal.";

/** Champs multipart (chaînes) ; `durationSec` ≤ `voice.maxDurationSec` vérifié par le service. */
export const voiceFieldsBody = z.object({
  durationSec: z.coerce
    .number({ error: "Durée en secondes attendue (1 à 120)." })
    .refine(Number.isFinite, { error: "Durée en secondes attendue (1 à 120)." })
    .min(1, { error: "Durée en secondes attendue (1 à 120)." })
    .max(120, { error: "Durée en secondes attendue (1 à 120)." }),
  // S-26 : une seule ligne, sans contrôle (CR/LF compris) ni bidi.
  name: z
    .string({ error: "Texte attendu." })
    .transform(toSingleLine)
    .pipe(z.string().trim().max(80, { error: "Au plus 80 caractères." }))
    .optional()
    .transform((v) => (v ? v : null)),
  email: z
    .string({ error: "Texte attendu." })
    .trim()
    .max(254, { error: "Au plus 254 caractères." })
    .refine((v) => v === "" || z.email().safeParse(v).success, { error: "Adresse e-mail invalide." })
    .optional()
    .transform((v) => (v ? v : null)),
  consent: z.literal("true", { error: VOICE_CONSENT_MESSAGE }),
  website: z.string().optional(),
});
export type VoiceFields = z.infer<typeof voiceFieldsBody>;

export const updateVoiceBody = z.object({ listened: z.boolean({ error: "Booléen attendu (true ou false)." }) });
export type UpdateVoiceInput = z.infer<typeof updateVoiceBody>;

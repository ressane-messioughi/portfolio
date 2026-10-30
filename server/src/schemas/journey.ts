import { z } from "zod";
import { visitPath } from "./visits.js";

// API v1.10 §6 duodecies — événements de parcours (le type `command` est en LECTURE seule : il vient de terminal_history).

export const MAX_EVENTS_PER_BATCH = 50;
export const MAX_EVENTS_PER_SESSION = 500;
export const SAFARI_TITLE_INPUT_MAX = 2000; // borne d'entrée ; stocké tronqué à 120 (R-20)
export const SAFARI_URL_INPUT_MAX = 2048;
export const SAFARI_TITLE_MAX = 120;
export const SAFARI_PATH_MAX = 300;
export const SAFARI_URL_MAX = 500;
export const CHECK_REASONS = [
  "ok", "x-frame-options", "frame-ancestors", "self", "not-https", "blocked-address", "too-many-redirects", "http-error",
  "timeout", "unreachable",
] as const;

const at = z.iso.datetime({ offset: true, error: "Date ISO 8601 attendue." });

const pageEvent = z.object({ type: z.literal("page"), at, path: visitPath });
const appEvent = z.object({
  type: z.literal("app"),
  at,
  appId: z.string({ error: "Identifiant d'application attendu." }).regex(/^[a-z][a-z0-9-]{0,30}$/, { error: "Identifiant d'application invalide." }),
  action: z.enum(["open", "close"], { error: "Action attendue : open ou close." }),
});
const safariEvent = z.object({
  type: z.literal("safari"),
  at,
  url: z
    .string({ error: "URL attendue." })
    .max(SAFARI_URL_INPUT_MAX, { error: `Au plus ${SAFARI_URL_INPUT_MAX} caractères.` })
    .refine((v) => {
      try {
        new URL(v);
        return true;
      } catch {
        return false;
      }
    }, { error: "URL attendue." }), // R-20 : non-https → événement ignoré (journey.service)
  host: z.string({ error: "Hôte attendu." }).max(253, { error: "Au plus 253 caractères." }), // ignoré : recalculé (R-20)
  title: z.string({ error: "Titre ou null attendu." }).max(SAFARI_TITLE_INPUT_MAX, { error: `Au plus ${SAFARI_TITLE_INPUT_MAX} caractères.` }).nullable(),
  embeddable: z.boolean({ error: "Booléen attendu (true ou false)." }),
  reason: z.enum(CHECK_REASONS, { error: "Raison de vérification inconnue." }),
});

export const journeyEvent = z.discriminatedUnion("type", [pageEvent, appEvent, safariEvent], {
  error: "Type d'événement attendu : page, app ou safari.",
});
export type JourneyEventInput = z.infer<typeof journeyEvent>;

export const journeyBody = z.object({
  events: z
    .array(journeyEvent, { error: "Liste d'événements attendue." })
    .min(1, { error: "Au moins un événement." })
    .max(MAX_EVENTS_PER_BATCH, { error: `Au plus ${MAX_EVENTS_PER_BATCH} événements.` }),
});
export type JourneyBody = z.infer<typeof journeyBody>;

/** R-20 : URL Safari renormalisée (https, sans identifiants, query ni fragment, hôte punycode minuscule, chemin ≤ 300). */
export function normalizeSafariUrl(raw: string): { url: string; host: string } | null {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return null;
  }
  if (u.protocol !== "https:" || u.hostname === "") return null;
  const host = u.hostname.toLowerCase();
  const port = u.port ? `:${u.port}` : "";
  const url = `https://${host}${port}${u.pathname.slice(0, SAFARI_PATH_MAX)}`;
  return url.length <= SAFARI_URL_MAX ? { url, host } : null;
}

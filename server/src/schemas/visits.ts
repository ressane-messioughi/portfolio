import { z } from "zod";
import { isRealDate, pagination, queryBoolean } from "./common.js";

// API v1.10 §6 undecies — mesure d'audience (ni IP, ni user-agent stockés).

export const VISIT_LAYOUTS = ["desktop", "ipad", "iphone"] as const;
export type VisitLayout = (typeof VISIT_LAYOUTS)[number];
export const VISIT_BROWSERS = ["chrome", "safari", "firefox", "edge", "opera", "samsung", "other"] as const;
export const VISIT_PATH_MAX = 200;
export const DURATION_INPUT_MAX = 86_400;
export const DURATION_STORED_MAX = 14_400;
export const STATS_MAX_DAYS = 1000;

/** R-04 : "/" ou route hash du client ("#/projets", "#/blog/mon-article"), sans query ni majuscules. */
export const VISIT_PATH = /^(\/|#\/[a-z0-9-]{1,40}(\/[a-z0-9-]{1,80})?)$/;
/** R-04 : premier segment autorisé (routes publiques du client ; étendre = version mineure du contrat). */
/** R-04 : premiers segments des routes publiques du client (client/src/apps/registry.ts) ; `admin` exclu. */
export const PUBLIC_ROUTES = [
  "projets", "cv", "blog", "messages", "contact", "terminal", "safari", "quicktime", "musique", "jeux", "apercu",
  "a-propos", "confidentialite", "connexion",
  // v1.11 : Plans, Terre, Skull, Ressane Code, Notes.
  "plans", "terre", "bras-et-main", "assistant", "notes",
  // v1.12 : pages libres, Livre, Corbeille, Mémo vocal.
  "page", "livre", "corbeille", "memo-vocal",
] as const;
const PUBLIC_ROUTE_SET = new Set<string>(PUBLIC_ROUTES);

export function isPublicVisitPath(path: string): boolean {
  if (!VISIT_PATH.test(path)) return false;
  return path === "/" || PUBLIC_ROUTE_SET.has(path.slice(2).split("/")[0]!);
}

export const visitPath = z
  .string({ error: "Chemin attendu." })
  .max(VISIT_PATH_MAX, { error: `Au plus ${VISIT_PATH_MAX} caractères.` })
  .refine(isPublicVisitPath, { error: "Chemin attendu : « / » ou une route publique du portfolio (#/projets…)." });

const layout = z.enum(VISIT_LAYOUTS, { error: "Valeur attendue : desktop, ipad ou iphone." });
const browser = z.enum(VISIT_BROWSERS, { error: `Valeur attendue : ${VISIT_BROWSERS.join(", ")}.` });

export const createVisitBody = z.object({
  path: visitPath,
  referrer: z.string({ error: "Référent ou null attendu." }).max(500, { error: "Au plus 500 caractères." }).nullable().default(null),
  layout,
  lang: z.string({ error: "Langue ou null attendue." }).max(35, { error: "Au plus 35 caractères." }).nullable().default(null),
});
export type CreateVisitInput = z.infer<typeof createVisitBody>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const visitIdParams = z.object({
  visitId: z.string().regex(UUID, { error: "Identifiant de visite invalide." }).transform((v) => v.toLowerCase()),
});
export type VisitIdParams = z.infer<typeof visitIdParams>;

export const endVisitBody = z.object({
  durationSec: z
    .number({ error: `Entier attendu (0 à ${DURATION_INPUT_MAX}).` })
    .int({ error: `Entier attendu (0 à ${DURATION_INPUT_MAX}).` })
    .min(0, { error: `Durée entre 0 et ${DURATION_INPUT_MAX} secondes.` })
    .max(DURATION_INPUT_MAX, { error: `Durée entre 0 et ${DURATION_INPUT_MAX} secondes.` }),
});
export type EndVisitInput = z.infer<typeof endVisitBody>;

const date = z.string({ error: "Date attendue (AAAA-MM-JJ)." }).refine(isRealDate, { error: "Date attendue (AAAA-MM-JJ)." });
const rangeOrder = <T extends { from?: string | undefined; to?: string | undefined }>(v: T) => !v.from || !v.to || v.from <= v.to;
const RANGE_ERROR = { error: "La date de début doit précéder la date de fin.", path: ["to"] };

const filters = {
  from: date.optional(),
  to: date.optional(),
  path: z.string({ error: "Chemin attendu." }).max(VISIT_PATH_MAX, { error: `Au plus ${VISIT_PATH_MAX} caractères.` }).optional(),
  layout: layout.optional(),
  browser: browser.optional(),
  /** Domaine exact, ou `direct` (= référent null). */
  referrer: z.string({ error: "Domaine attendu." }).trim().toLowerCase().min(1).max(253, { error: "Au plus 253 caractères." }).optional(),
};

export const visitListQuery = z.object({ ...pagination(50, 200), ...filters }).refine(rangeOrder, RANGE_ERROR);
export type VisitListQuery = z.infer<typeof visitListQuery>;

export const visitFiltersQuery = z.object(filters).refine(rangeOrder, RANGE_ERROR);
export type VisitFilters = z.infer<typeof visitFiltersQuery>;

export const visitStatsQuery = z
  .object({ ...filters, granularity: z.enum(["day", "week"], { error: "Valeur attendue : day ou week." }).default("day") })
  .refine(rangeOrder, RANGE_ERROR);
export type VisitStatsQuery = z.infer<typeof visitStatsQuery>;

export const visitDeleteQuery = z
  .object({ from: date.optional(), to: date.optional(), all: queryBoolean.optional(), totals: queryBoolean.optional() })
  .refine(rangeOrder, RANGE_ERROR)
  .refine((v) => v.all === true || v.from !== undefined || v.to !== undefined, {
    error: "Précisez une plage (from et/ou to) ou all=true.",
    path: [""],
  });
export type VisitDeleteQuery = z.infer<typeof visitDeleteQuery>;

/** v1.12 : POST /api/visits/reset-total — `{ confirm: "RESET" }` exactement. */
/** v1.13 : nom donné par l'admin à une visite (vide ou null = effacer). */
export const renameVisitBody = z.strictObject({
  label: z
    .string()
    .trim()
    .max(80, { error: "80 caractères maximum." })
    .nullable()
    .transform((v) => v || null),
});
export type RenameVisitBody = z.infer<typeof renameVisitBody>;

export const resetTotalBody = z.strictObject({
  confirm: z.literal("RESET", { error: "Confirmation attendue : « RESET »." }),
});

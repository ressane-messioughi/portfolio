import { z } from "zod";
import { AT_LEAST_ONE_FIELD, atLeastOneField } from "./common.js";

// API v1.11 §6 quattuordecies — recommandations (app Notes).

export const RECOMMENDATION_RELATIONS = ["colleague", "manager", "client", "trainer", "other"] as const;
export const RECOMMENDATION_STATUSES = ["pending", "approved", "rejected"] as const;
export type RecommendationStatus = (typeof RECOMMENDATION_STATUSES)[number];
export const MAX_PENDING_RECOMMENDATIONS = 50; // R-50
export const RECOMMENDATION_THANKS = "Merci ! Votre recommandation sera visible après validation par Ressane.";

/** Texte brut : caractères de contrôle retirés (sauf saut de ligne et tabulation), jamais interprété comme HTML. */
// eslint-disable-next-line no-control-regex
// S-22 : aussi les contrôles bidirectionnels (LRM, RLM, LRE…RLO, LRI…PDI), qui pourraient inverser l'affichage.
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u200E\u200F\u202A-\u202E\u2066-\u2069]/g;
const plainText = (min: number, max: number, what: string, multiline = false) =>
  z
    .string({ error: `${what} attendu.` })
    .transform((v) => {
      const cleaned = v.replace(/\r\n?/g, "\n").replace(CONTROL, "");
      return (multiline ? cleaned : cleaned.replace(/[\n\t]+/g, " ")).trim();
    })
    .pipe(
      z
        .string()
        .min(min, { error: `Au moins ${min} caractères.` })
        .max(max, { error: `Au plus ${max} caractères.` }),
    );

/** R-49 : https, sans identifiants ni port, hôte ASCII sans punycode, linkedin.com ou sous-domaine. */
export function isLinkedinUrl(value: string): boolean {
  let u: URL;
  try {
    u = new URL(value);
  } catch {
    return false;
  }
  if (u.protocol !== "https:" || u.username !== "" || u.password !== "" || u.port !== "") return false;
  const host = u.hostname;
  if (!/^[a-z0-9.-]+$/.test(host) || host.split(".").some((label) => label.startsWith("xn--"))) return false;
  return host === "linkedin.com" || host.endsWith(".linkedin.com");
}

const name = plainText(2, 80, "Le nom");
const role = plainText(2, 120, "Le poste");
const relation = z.enum(RECOMMENDATION_RELATIONS, { error: `Relation attendue : ${RECOMMENDATION_RELATIONS.join(", ")}.` });
const text = plainText(50, 2000, "Le texte", true);
/** v1.13 : note en étoiles, 1 à 5. */
const rating = z.number({ error: "Note de 1 à 5 attendue." }).int({ error: "Note entière attendue." }).min(1, { error: "Au moins 1 étoile." }).max(5, { error: "Au plus 5 étoiles." }).nullable();
const linkedinUrl = z
  .string({ error: "URL LinkedIn ou null attendue." })
  .trim()
  .max(300, { error: "Au plus 300 caractères." })
  .refine((v) => v === "" || isLinkedinUrl(v), { error: "URL https://…linkedin.com/… attendue." })
  .transform((v) => (v === "" ? null : v))
  .nullable();
const email = z
  .string({ error: "E-mail ou null attendu." })
  .trim()
  .max(254, { error: "Au plus 254 caractères." })
  .refine((v) => v === "" || z.email().safeParse(v).success, { error: "Adresse e-mail invalide." })
  .transform((v) => (v === "" ? null : v))
  .nullable();

export const createRecommendationBody = z.object({
  name,
  role,
  relation,
  text,
  rating: rating.optional().transform((v) => v ?? null),
  linkedinUrl: linkedinUrl.optional().transform((v) => v ?? null),
  email: email.optional().transform((v) => v ?? null),
  // R-51 : case non pré-cochée, obligatoire.
  publishConsent: z.literal(true, { error: "Vous devez accepter la publication pour envoyer la recommandation." }),
  // Pot de miel : rempli → 201 sans rien stocker.
  website: z.string({ error: "Texte attendu." }).max(500, { error: "Au plus 500 caractères." }).optional(),
});
export type CreateRecommendationInput = z.infer<typeof createRecommendationBody>;

/** PATCH admin : `email` n'accepte que null (effacement manuel). */
export const updateRecommendationBody = z
  .object({
    status: z.enum(RECOMMENDATION_STATUSES, { error: "Statut attendu : pending, approved ou rejected." }),
    name,
    role,
    relation,
    text,
    rating,
    linkedinUrl,
    featured: z.boolean({ error: "Booléen attendu (true ou false)." }),
    email: z.null({ error: "Seul null est accepté (effacement de l'e-mail)." }),
  })
  .partial()
  .refine(atLeastOneField, AT_LEAST_ONE_FIELD);
export type UpdateRecommendationInput = z.infer<typeof updateRecommendationBody>;

export const recommendationListQuery = z.object({
  status: z.enum([...RECOMMENDATION_STATUSES, "all"], { error: "Valeur attendue : pending, approved, rejected ou all." }).default("all"),
});
export type RecommendationListQuery = z.infer<typeof recommendationListQuery>;

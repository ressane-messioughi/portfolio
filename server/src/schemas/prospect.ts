import { z } from "zod";
import {
  AT_LEAST_ONE_FIELD,
  atLeastOneField,
  nullableDate,
  nullableEmail,
  nullableHttpUrl,
  nullableText,
  pagination,
  queryBoolean,
  searchQuery,
  text,
} from "./common.js";

export const PROSPECT_STATUSES = ["new", "contacted", "meeting", "proposal", "won", "lost"] as const;
export const PROSPECT_SOURCES = [
  "linkedin",
  "email",
  "phone",
  "referral",
  "website",
  "contact_form",
  "event",
  "other",
] as const;

export const prospectStatus = z.enum(PROSPECT_STATUSES, {
  error: `Statut attendu : ${PROSPECT_STATUSES.join(", ")}.`,
});
export const prospectSource = z.enum(PROSPECT_SOURCES, {
  error: `Source attendue : ${PROSPECT_SOURCES.join(", ")}.`,
});
export type ProspectStatus = z.infer<typeof prospectStatus>;
export type ProspectSource = z.infer<typeof prospectSource>;

const hasAtMostTwoDecimals = (v: number): boolean => Math.abs(v * 100 - Math.round(v * 100)) < 1e-6;

const prospectFields = {
  name: text(1, 120),
  company: nullableText(120),
  email: nullableEmail,
  phone: z
    .string()
    .trim()
    .max(30, { error: "Au plus 30 caractères." })
    .regex(/^[0-9 +().-]*$/, { error: "Caractères autorisés : chiffres, espaces, + ( ) . -" })
    .transform((v) => (v === "" ? null : v))
    .nullable(),
  website: nullableHttpUrl,
  source: prospectSource,
  status: prospectStatus,
  estimatedValue: z
    .number({ error: "Montant invalide." })
    .min(0, { error: "Montant entre 0 et 10 000 000." })
    .max(10_000_000, { error: "Montant entre 0 et 10 000 000." })
    .refine(hasAtMostTwoDecimals, { error: "2 décimales au maximum." })
    .nullable(),
  notes: text(0, 10000),
  nextFollowUp: nullableDate,
  lastContactedAt: nullableDate,
};

export const createProspectBody = z.object({
  name: prospectFields.name,
  company: prospectFields.company.default(null),
  email: prospectFields.email.default(null),
  phone: prospectFields.phone.default(null),
  website: prospectFields.website.default(null),
  source: prospectFields.source.default("other"),
  status: prospectFields.status.default("new"),
  estimatedValue: prospectFields.estimatedValue.default(null),
  notes: prospectFields.notes.default(""),
  nextFollowUp: prospectFields.nextFollowUp.default(null),
  lastContactedAt: prospectFields.lastContactedAt.default(null),
});
export type CreateProspectInput = z.infer<typeof createProspectBody>;

export const updateProspectBody = z.object(prospectFields).partial().refine(atLeastOneField, AT_LEAST_ONE_FIELD);
export type UpdateProspectInput = z.infer<typeof updateProspectBody>;

export const PROSPECT_SORTS = ["nextFollowUp", "updatedAt", "createdAt", "name", "estimatedValue"] as const;

export const prospectListQuery = z.object({
  ...pagination(50, 200),
  status: z
    .union([z.string(), z.array(z.string())])
    .transform((v) =>
      (Array.isArray(v) ? v.join(",") : v)
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
    )
    .pipe(z.array(prospectStatus).min(1, { error: "Au moins un statut." }))
    .optional(),
  source: prospectSource.optional(),
  q: searchQuery.optional(),
  due: queryBoolean.optional(),
  sort: z.enum(PROSPECT_SORTS, { error: `Tri attendu : ${PROSPECT_SORTS.join(", ")}.` }).default("updatedAt"),
  order: z.enum(["asc", "desc"], { error: "Ordre attendu : asc ou desc." }).optional(),
});
export type ProspectListQuery = z.infer<typeof prospectListQuery>;

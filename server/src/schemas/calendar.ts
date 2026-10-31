import { z } from "zod";

const isoDate = z
  .string({ error: "Date attendue." })
  .max(40)
  .refine((v) => !Number.isNaN(Date.parse(v)), { error: "Date invalide." })
  .transform((v) => new Date(v).toISOString());

export const CALENDAR_COLORS = ["orange", "red", "yellow", "green", "blue", "purple", "gray"] as const;

export const rangeQuery = z.object({ from: isoDate.optional(), to: isoDate.optional() });
export type RangeQuery = z.infer<typeof rangeQuery>;

const itemFields = {
  kind: z.enum(["slot", "event"]),
  startsAt: isoDate,
  endsAt: isoDate,
  title: z.string().trim().max(120, { error: "Au plus 120 caractères." }),
  note: z.string().trim().max(2000, { error: "Au plus 2000 caractères." }),
  color: z.enum(CALENDAR_COLORS),
};
const ordered = (v: { startsAt?: string; endsAt?: string }) => !v.startsAt || !v.endsAt || v.endsAt > v.startsAt;
const MAX_SPAN_MS = 24 * 3600_000;
const shortEnough = (v: { startsAt?: string; endsAt?: string }) =>
  !v.startsAt || !v.endsAt || Date.parse(v.endsAt) - Date.parse(v.startsAt) <= MAX_SPAN_MS;

export const createItemBody = z
  .object({
    ...itemFields,
    kind: itemFields.kind.default("slot"),
    title: itemFields.title.default(""),
    note: itemFields.note.default(""),
    color: itemFields.color.default("orange"),
    /** Répète le créneau chaque semaine (0 = une seule fois). */
    repeatWeeks: z.number().int().min(0).max(26).default(0),
  })
  .refine(ordered, { error: "La fin doit suivre le début.", path: ["endsAt"] })
  .refine(shortEnough, { error: "24 h au plus.", path: ["endsAt"] });
export type CreateItemInput = z.infer<typeof createItemBody>;

export const updateItemBody = z
  .object({
    startsAt: itemFields.startsAt.optional(),
    endsAt: itemFields.endsAt.optional(),
    title: itemFields.title.optional(),
    note: itemFields.note.optional(),
    color: itemFields.color.optional(),
    kind: itemFields.kind.optional(),
  })
  .refine(ordered, { error: "La fin doit suivre le début.", path: ["endsAt"] });
export type UpdateItemInput = z.infer<typeof updateItemBody>;

export const bookBody = z.object({
  name: z.string({ error: "Nom attendu." }).trim().min(2, { error: "Nom trop court." }).max(80),
  email: z.email({ error: "Adresse e-mail invalide." }).max(200),
  message: z.string().trim().max(1000, { error: "Au plus 1000 caractères." }).default(""),
});
export type BookInput = z.infer<typeof bookBody>;

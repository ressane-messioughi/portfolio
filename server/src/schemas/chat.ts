import { z } from "zod";
import { AT_LEAST_ONE_FIELD, atLeastOneField, pagination } from "./common.js";

const isEmail = (value: string): boolean => z.email().safeParse(value).success;
const emptyToNull = (value: string): string | null => (value === "" ? null : value);

const messageText = (max: number) =>
  z
    .string({ error: "Le message ne peut pas être vide." })
    .trim()
    .min(1, { error: "Le message ne peut pas être vide." })
    .max(max, { error: `Le message ne doit pas dépasser ${max} caractères.` });

// API v1.4 §6 ter.
export const startConversationBody = z.object({
  name: z
    .string()
    .trim()
    .max(80, { error: "Le nom doit contenir au plus 80 caractères." })
    .transform(emptyToNull)
    .nullable()
    .optional(),
  email: z
    .string()
    .trim()
    .max(254, { error: "L'e-mail n'est pas valide." })
    .refine((v) => v === "" || isEmail(v), { error: "L'e-mail n'est pas valide." })
    .transform(emptyToNull)
    .nullable()
    .optional(),
  message: messageText(2000).optional(),
  website: z.string().optional(),
});
export type StartConversationInput = z.infer<typeof startConversationBody>;

export const visitorMessageBody = z.object({ text: messageText(2000) });
export type VisitorMessageBody = z.infer<typeof visitorMessageBody>;

export const adminMessageBody = z.object({ text: messageText(2000) });
export type AdminMessageBody = z.infer<typeof adminMessageBody>;

export const afterQuery = z.object({
  after: z.coerce
    .number({ error: "Entier ≥ 0 attendu." })
    .int({ error: "Entier ≥ 0 attendu." })
    .min(0, { error: "Entier ≥ 0 attendu." })
    .default(0),
});
export type AfterQuery = z.infer<typeof afterQuery>;

export const inboxQuery = z.object({
  ...pagination(50, 100),
  status: z.enum(["open", "closed", "all"], { error: "Valeur attendue : open, closed ou all." }).default("all"),
});
export type InboxQuery = z.infer<typeof inboxQuery>;

export const updateConversationBody = z
  .object({
    status: z.enum(["open", "closed"], { error: "Valeur attendue : open ou closed." }).optional(),
    read: z.literal(true, { error: "Seule la valeur true est acceptée." }).optional(),
  })
  .refine(atLeastOneField, AT_LEAST_ONE_FIELD);
export type UpdateConversationBody = z.infer<typeof updateConversationBody>;

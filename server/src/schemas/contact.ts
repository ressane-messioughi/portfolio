import { z } from "zod";
import { pagination, queryBoolean } from "./common.js";

const isEmail = (value: string): boolean => z.email().safeParse(value).success;

// Messages FR fixés par le contrat v1.2 (alignés sur le formulaire PORTFOLIO-V2).
export const contactBody = z.object({
  subject: z
    .string({ error: "Le sujet doit contenir au moins 2 caractères." })
    .trim()
    .min(2, { error: "Le sujet doit contenir au moins 2 caractères." })
    .max(100, { error: "Le sujet doit contenir au plus 100 caractères." }),
  email: z
    .string({ error: "L'e-mail est obligatoire." })
    .trim()
    .min(1, { error: "L'e-mail est obligatoire." })
    .max(254, { error: "L'e-mail n'est pas valide." })
    .refine(isEmail, { error: "L'e-mail n'est pas valide." }),
  message: z
    .string({ error: "Le message doit contenir au moins 10 caractères." })
    .trim()
    .min(10, { error: "Le message doit contenir au moins 10 caractères." })
    .max(2000, { error: "Le message doit contenir au plus 2000 caractères." }),
  name: z
    .string()
    .trim()
    .max(100, { error: "Le nom doit contenir au plus 100 caractères." })
    .transform((v) => (v === "" ? null : v))
    .nullable()
    .optional(),
  website: z.string().optional(),
});
export type ContactInput = z.infer<typeof contactBody>;

export const messageListQuery = z.object({
  ...pagination(20, 100),
  unread: queryBoolean.optional(),
});
export type MessageListQuery = z.infer<typeof messageListQuery>;

export const updateMessageBody = z.object({
  read: z.boolean({ error: "Booléen attendu." }),
});
export type UpdateMessageBody = z.infer<typeof updateMessageBody>;

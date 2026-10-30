import { z } from "zod";
import "./common.js";

export const BCRYPT_MAX_BYTES = 72;

const isEmail = (value: string): boolean => z.email().safeParse(value).success;

const currentPassword = z
  .string({ error: "Le mot de passe actuel est obligatoire." })
  .min(1, { error: "Le mot de passe actuel est obligatoire." })
  .max(200, { error: "Au plus 200 caractères." });

// Messages FR fixés par le contrat v1.4 §2.
export const changePasswordBody = z.object({
  currentPassword,
  newPassword: z
    .string({ error: "Le mot de passe doit contenir au moins 12 caractères." })
    .min(12, { error: "Le mot de passe doit contenir au moins 12 caractères." })
    .max(200, { error: "Le mot de passe ne doit pas dépasser 200 caractères." })
    // v1.4.2 : bcrypt ne prend en compte que 72 octets → refus explicite plutôt que troncature silencieuse.
    .refine((v) => v.length > 200 || Buffer.byteLength(v, "utf8") <= BCRYPT_MAX_BYTES, {
      error: "Le mot de passe est trop long (72 caractères maximum, moins s'il contient des accents ou des emojis).",
    }),
});
export type ChangePasswordBody = z.infer<typeof changePasswordBody>;

export const changeAccountBody = z.object({
  email: z
    .string({ error: "L'e-mail n'est pas valide." })
    .trim()
    .max(254, { error: "L'e-mail n'est pas valide." })
    .refine(isEmail, { error: "L'e-mail n'est pas valide." })
    .transform((v) => v.toLowerCase()),
  currentPassword,
});
export type ChangeAccountBody = z.infer<typeof changeAccountBody>;

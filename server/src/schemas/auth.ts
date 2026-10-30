import { z } from "zod";
import { email } from "./common.js";

export const loginBody = z.object({
  email,
  password: z
    .string()
    .min(1, { error: "Le mot de passe est obligatoire." })
    .max(200, { error: "Au plus 200 caractères." }),
});
export type LoginBody = z.infer<typeof loginBody>;

import { z } from "zod";
import { normalizeCheckUrl } from "../services/browserCheck.service.js";

const URL_ERROR = "URL https:// attendue (port 443, sans identifiants, 2000 caractères au plus).";

/** v1.9 §6 nonies : `url` normalisée (fragment retiré) ; toute entrée hors règles → 400. */
export const browserCheckQuery = z.object({
  url: z
    .string({ error: URL_ERROR })
    .transform((v, ctx) => {
      const normalized = normalizeCheckUrl(v);
      if (normalized === null) {
        ctx.addIssue({ code: "custom", message: URL_ERROR });
        return z.NEVER;
      }
      return normalized;
    }),
});
export type BrowserCheckQuery = z.infer<typeof browserCheckQuery>;

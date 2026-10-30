import type { AdminIdentity } from "../middlewares/auth.js";

declare global {
  namespace Express {
    interface Request {
      /** Défini par `requireAdmin` / `optionalAuth` quand le jeton est valide. */
      admin?: AdminIdentity;
      /** Query validée par `validate({ query })` (Express 5 : `req.query` est en lecture seule). */
      validatedQuery?: unknown;
      /** Paramètres validés par `validate({ params })` (ex. `id` converti en nombre). */
      validatedParams?: unknown;
      /** Conversation de chat authentifiée par `X-Chat-Token` (middleware chatToken). */
      chatConversationId?: string;
    }
  }
}

export {};

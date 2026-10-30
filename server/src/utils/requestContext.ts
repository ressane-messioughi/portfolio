import { AsyncLocalStorage } from "node:async_hooks";
import type { RequestHandler } from "express";

/** Contexte de la requête en cours (IP réelle derrière Nginx, navigateur, heure), lu par les e-mails de notification. */
export type RequestMeta = { ip: string; userAgent: string; at: Date };

const storage = new AsyncLocalStorage<RequestMeta>();

export const requestContextMiddleware: RequestHandler = (req, _res, next) => {
  storage.run({ ip: req.ip ?? "", userAgent: req.get("user-agent") ?? "", at: new Date() }, next);
};

/** Contexte de la requête qui a déclenché l'appel (y compris après la réponse, dans les promesses qu'elle a créées). */
export function currentRequestMeta(): RequestMeta | undefined {
  return storage.getStore();
}

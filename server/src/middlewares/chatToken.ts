import type { RequestHandler } from "express";
import { isConversationId, type ChatService } from "../services/chat.service.js";
import { notFoundError } from "../utils/HttpError.js";

/**
 * Routes visiteur du chat (API v1.4.1 §6 ter) : vérifie l'en-tête `X-Chat-Token` pour la conversation `:id`.
 * `:id` non-UUID, jeton absent ou faux, conversation inexistante → 404
 * (jamais 401 : ne révèle rien et ne déconnecte pas l'admin côté client).
 */
export function createChatTokenMiddleware(chat: ChatService): RequestHandler {
  return (req, _res, next) => {
    const id = req.params.id;
    if (!isConversationId(id) || !chat.verifyVisitorToken(id, req.get("x-chat-token"))) {
      throw notFoundError("Discussion introuvable.");
    }
    req.chatConversationId = id;
    next();
  };
}

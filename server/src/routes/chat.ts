import { Router, type RequestHandler } from "express";
import { validate } from "../middlewares/validate.js";
import {
  adminMessageBody,
  afterQuery,
  inboxQuery,
  startConversationBody,
  updateConversationBody,
  visitorMessageBody,
  type AdminMessageBody,
  type AfterQuery,
  type InboxQuery,
  type StartConversationInput,
  type UpdateConversationBody,
  type VisitorMessageBody,
} from "../schemas/chat.js";
import type { ChatService } from "../services/chat.service.js";

/**
 * API v1.4.1 §6 ter : routes visiteur (`X-Chat-Token`) et boîte de réception admin.
 * `:id` = UUID de conversation ; un `:id` non-UUID donne 404 (vérifié par chatToken / le service).
 */
export function chatRouter(deps: {
  chat: ChatService;
  requireAdmin: RequestHandler;
  chatToken: RequestHandler;
  chatStartLimiter: RequestHandler;
  chatMessageLimiter: RequestHandler;
  chatPollLimiter: RequestHandler;
}): Router {
  const { chat, requireAdmin, chatToken, chatPollLimiter } = deps;
  const router = Router();
  const conversationId = (req: { params: Record<string, string | string[] | undefined> }): string => String(req.params.id);

  // --- Visiteur ---------------------------------------------------------------
  router.post("/conversations", deps.chatStartLimiter, validate({ body: startConversationBody }), async (req, res) => {
    res.status(201).json(await chat.start(req.body as StartConversationInput));
  });

  router.get("/conversations/:id/messages", chatPollLimiter, chatToken, validate({ query: afterQuery }), (req, res) => {
    const { after } = req.validatedQuery as AfterQuery;
    res.json(chat.visitorMessages(req.chatConversationId!, after));
  });

  router.post(
    "/conversations/:id/messages",
    deps.chatMessageLimiter,
    chatToken,
    validate({ body: visitorMessageBody }),
    async (req, res) => {
      res.status(201).json(await chat.visitorSend(req.chatConversationId!, (req.body as VisitorMessageBody).text));
    },
  );

  router.post("/conversations/:id/ping", chatPollLimiter, chatToken, (req, res) => {
    chat.ping(req.chatConversationId!);
    res.status(204).end();
  });

  // --- Admin ------------------------------------------------------------------
  router.get("/inbox", chatPollLimiter, requireAdmin, validate({ query: inboxQuery }), (req, res) => {
    res.json(chat.inbox(req.validatedQuery as InboxQuery));
  });

  router.get("/inbox/:id", chatPollLimiter, requireAdmin, validate({ query: afterQuery }), (req, res) => {
    const { after } = req.validatedQuery as AfterQuery;
    res.json(chat.adminConversation(conversationId(req), after));
  });

  router.post("/inbox/:id/messages", requireAdmin, validate({ body: adminMessageBody }), (req, res) => {
    res.status(201).json(chat.adminSend(conversationId(req), (req.body as AdminMessageBody).text));
  });

  router.patch("/inbox/:id", requireAdmin, validate({ body: updateConversationBody }), (req, res) => {
    res.json(chat.update(conversationId(req), req.body as UpdateConversationBody));
  });

  router.delete("/inbox/:id", requireAdmin, (req, res) => {
    chat.remove(conversationId(req));
    res.status(204).end();
  });

  return router;
}

import { Router, type RequestHandler } from "express";
import { validate } from "../middlewares/validate.js";
import { idParams, type IdParams } from "../schemas/common.js";
import {
  contactBody,
  messageListQuery,
  updateMessageBody,
  type ContactInput,
  type MessageListQuery,
  type UpdateMessageBody,
} from "../schemas/contact.js";
import type { ContactService } from "../services/contact.service.js";

export function contactRouter(deps: {
  contact: ContactService;
  requireAdmin: RequestHandler;
  contactLimiter: RequestHandler;
}): Router {
  const { contact, requireAdmin, contactLimiter } = deps;
  const router = Router();

  router.post("/", contactLimiter, validate({ body: contactBody }), async (req, res) => {
    res.status(201).json(await contact.submit(req.body as ContactInput));
  });

  router.get("/messages", requireAdmin, validate({ query: messageListQuery }), (req, res) => {
    res.json(contact.list(req.validatedQuery as MessageListQuery));
  });

  router.patch("/messages/:id", requireAdmin, validate({ params: idParams, body: updateMessageBody }), (req, res) => {
    const { id } = req.validatedParams as IdParams;
    res.json(contact.setRead(id, (req.body as UpdateMessageBody).read));
  });

  router.delete("/messages/:id", requireAdmin, validate({ params: idParams }), (req, res) => {
    const { id } = req.validatedParams as IdParams;
    contact.remove(id);
    res.status(204).end();
  });

  return router;
}

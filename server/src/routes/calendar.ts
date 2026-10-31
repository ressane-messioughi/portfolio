import { Router, type RequestHandler } from "express";
import { validate } from "../middlewares/validate.js";
import { idParams, type IdParams } from "../schemas/common.js";
import {
  bookBody,
  createItemBody,
  rangeQuery,
  updateItemBody,
  type BookInput,
  type CreateItemInput,
  type RangeQuery,
  type UpdateItemInput,
} from "../schemas/calendar.js";
import type { CalendarService } from "../services/calendar.service.js";

/** v1.13 — Calendrier. Public : créneaux libres et réservation. Admin : gestion complète (façon Calendrier d'Apple). */
export function calendarRouter(deps: {
  calendar: CalendarService;
  requireAdmin: RequestHandler;
  bookLimiter: RequestHandler;
  originCheck: RequestHandler;
}): Router {
  const { calendar, requireAdmin, bookLimiter, originCheck } = deps;
  const router = Router();

  router.get("/slots", (_req, res) => {
    res.json({ items: calendar.openSlots() });
  });

  router.post("/slots/:id/book", bookLimiter, originCheck, validate({ params: idParams, body: bookBody }), async (req, res) => {
    const { id } = req.validatedParams as IdParams;
    res.status(201).json(await calendar.book(id, req.body as BookInput));
  });

  router.get("/items", requireAdmin, validate({ query: rangeQuery }), (req, res) => {
    res.json({ items: calendar.list(req.validatedQuery as RangeQuery) });
  });

  router.post("/items", requireAdmin, validate({ body: createItemBody }), (req, res) => {
    res.status(201).json({ items: calendar.create(req.body as CreateItemInput) });
  });

  router.patch("/items/:id", requireAdmin, validate({ params: idParams, body: updateItemBody }), (req, res) => {
    const { id } = req.validatedParams as IdParams;
    res.json(calendar.update(id, req.body as UpdateItemInput));
  });

  router.post("/items/:id/release", requireAdmin, validate({ params: idParams }), (req, res) => {
    const { id } = req.validatedParams as IdParams;
    res.json(calendar.release(id));
  });

  router.delete("/items/:id", requireAdmin, validate({ params: idParams }), (req, res) => {
    const { id } = req.validatedParams as IdParams;
    calendar.remove(id);
    res.status(204).end();
  });

  return router;
}

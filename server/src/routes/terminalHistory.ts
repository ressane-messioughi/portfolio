import { Router, type RequestHandler } from "express";
import { validate } from "../middlewares/validate.js";
import {
  createHistoryBody,
  historyCsvQuery,
  historyDeleteQuery,
  historyListQuery,
  type CreateHistoryInput,
  type HistoryDeleteQuery,
  type HistoryFilters,
  type HistoryListQuery,
} from "../schemas/terminalHistory.js";
import { csvCell, type TerminalHistoryService } from "../services/terminalHistory.service.js";
import type { VisitService } from "../services/visits.service.js";
import { requestContext } from "./visits.js";

/** API v1.8 §6 octies — monté sur `/api/terminal/history`. POST public (consentement côté client), le reste admin. */
export function terminalHistoryRouter(deps: {
  history: TerminalHistoryService;
  requireAdmin: RequestHandler;
  terminalHistoryLimiter: RequestHandler;
  visits: VisitService;
}): Router {
  const { history, requireAdmin, terminalHistoryLimiter, visits } = deps;
  const router = Router();

  router.post("/history", terminalHistoryLimiter, validate({ body: createHistoryBody }), (req, res) => {
    const input = req.body as CreateHistoryInput;
    // v1.10 (R-19) : sessionId = visitId d'une visite connue → accepté seulement avec l'empreinte du jour de cette visite.
    // Ancien sessionId UUID quelconque (sans visite) : rétrocompatible, simplement non relié.
    if (visits.exists(input.sessionId) && !visits.verify(input.sessionId, requestContext(req))) {
      res.status(204).end();
      return;
    }
    history.record(input);
    res.status(204).end();
  });

  router.get("/history", requireAdmin, validate({ query: historyListQuery }), (req, res) => {
    res.json(history.list(req.validatedQuery as HistoryListQuery));
  });

  router.get("/history.csv", requireAdmin, validate({ query: historyCsvQuery }), (req, res) => {
    res.set({
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="terminal-history.csv"',
      "Cache-Control": "no-store",
    });
    const lines = ["﻿id,createdAt,sessionId,input,resolved"];
    for (const e of history.iterate(req.validatedQuery as HistoryFilters)) {
      lines.push([e.id, e.createdAt, e.sessionId, e.input, e.resolved].map(csvCell).join(","));
    }
    res.send(`${lines.join("\r\n")}\r\n`);
  });

  router.delete("/history", requireAdmin, validate({ query: historyDeleteQuery }), (req, res) => {
    res.json({ deleted: history.remove(req.validatedQuery as HistoryDeleteQuery) });
  });

  return router;
}

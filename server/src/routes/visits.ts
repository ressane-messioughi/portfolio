import { Router, type Request, type RequestHandler } from "express";
import { validate } from "../middlewares/validate.js";
import {
  createVisitBody,
  endVisitBody,
  visitDeleteQuery,
  visitFiltersQuery,
  visitIdParams,
  visitListQuery,
  visitStatsQuery,
  resetTotalBody,
  renameVisitBody,
  type RenameVisitBody,
  type CreateVisitInput,
  type EndVisitInput,
  type VisitDeleteQuery,
  type VisitFilters,
  type VisitIdParams,
  type VisitListQuery,
  type VisitStatsQuery,
} from "../schemas/visits.js";
import { csvCell } from "../services/terminalHistory.service.js";
import type { VisitService } from "../services/visits.service.js";
import { notFoundError } from "../utils/HttpError.js";
import { isBot } from "../utils/userAgent.js";
import { journeyBody, type JourneyBody } from "../schemas/journey.js";
import type { JourneyService } from "../services/journey.service.js";

/** Contexte d'empreinte (R-19) : IP (selon TRUST_PROXY) et UA, jamais stockés. */
export const requestContext = (req: Request) => ({ ip: req.ip ?? "", userAgent: req.get("user-agent") ?? "" });

/**
 * API v1.10 §6 undecies — monté sur `/api` (chemins complets : `/visits.csv` n'est pas sous `/visits/`).
 * Routes fixes (`summary`, `stats`, `.csv`) déclarées avant la route paramétrée.
 */
export function visitsRouter(deps: {
  visits: VisitService;
  analyticsEnabled: () => boolean;
  requireAdmin: RequestHandler;
  optionalAuth: RequestHandler;
  visitLimiter: RequestHandler;
  journeyLimiter: RequestHandler;
  journey: JourneyService;
  /** v1.13 : appelé à chaque nouvelle visite enregistrée (notification push de l'admin). */
  onVisit?: (input: CreateVisitInput, ctx: { ip: string; userAgent: string }) => void;
}): Router {
  const { visits, analyticsEnabled, requireAdmin, optionalAuth, visitLimiter, journeyLimiter, journey, onVisit } = deps;
  const router = Router();

  router.get("/visits/summary", (_req, res) => {
    if (!analyticsEnabled()) throw notFoundError("Mesure d'audience désactivée.");
    res.set("Cache-Control", "public, max-age=60").json(visits.summary());
  });

  router.get("/visits/stats", requireAdmin, validate({ query: visitStatsQuery }), (req, res) => {
    res.json(visits.stats(req.validatedQuery as VisitStatsQuery));
  });

  router.get("/visits.csv", requireAdmin, validate({ query: visitFiltersQuery }), (req, res) => {
    res.set({
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="visites.csv"',
      "Cache-Control": "no-store",
    });
    const lines = ["﻿id,day,createdAt,visitor,path,referrerHost,layout,browser,lang,durationSec,label,ip,city,region,country,latitude,longitude"];
    for (const v of visits.iterate(req.validatedQuery as VisitFilters)) {
      lines.push(
        [v.id, v.day, v.createdAt, v.visitor, v.path, v.referrerHost, v.layout, v.browser, v.lang, v.durationSec, v.label, v.ip,
          v.location?.city ?? null, v.location?.region ?? null, v.location?.country ?? null,
          v.location?.latitude ?? null, v.location?.longitude ?? null].map(csvCell).join(","),
      );
    }
    res.send(`${lines.join("\r\n")}\r\n`);
  });

  router.get("/visits", requireAdmin, validate({ query: visitListQuery }), (req, res) => {
    res.json(visits.list(req.validatedQuery as VisitListQuery));
  });

  router.delete("/visits", requireAdmin, validate({ query: visitDeleteQuery }), (req, res) => {
    res.json({ deleted: visits.remove(req.validatedQuery as VisitDeleteQuery) });
  });

  // v1.12 : déclarée avant `/visits/:visitId/…`. Stats et sessions conservées.
  router.post("/visits/reset-total", requireAdmin, validate({ body: resetTotalBody }), (req, res) => {
    const result = visits.resetTotal();
    // R-61 : événement journalisé, sans donnée personnelle.
    req.log?.info({ event: "visits.total.reset", since: result.since }, "compteur de visiteurs remis à zéro");
    res.json(result);
  });

  router.patch(
    "/visits/:visitId",
    requireAdmin,
    validate({ params: visitIdParams, body: renameVisitBody }),
    (req, res) => {
      const visit = visits.rename((req.validatedParams as VisitIdParams).visitId, (req.body as RenameVisitBody).label);
      if (!visit) throw notFoundError("Visite introuvable.");
      res.json(visit);
    },
  );

  // Beacon de début. Exclus seulement (204, rien stocké) : robots/UA vide, session admin, mesure désactivée.
  // Sec-GPC et DNT ne sont pas pris en compte (décision utilisateur, API §6 undecies).
  router.post("/visits", visitLimiter, optionalAuth, validate({ body: createVisitBody }), (req, res) => {
    const ctx = requestContext(req);
    if (!analyticsEnabled() || req.admin || isBot(ctx.userAgent)) {
      res.status(204).end();
      return;
    }
    const visitId = visits.record(req.body as CreateVisitInput, ctx);
    onVisit?.(req.body as CreateVisitInput, ctx);
    res.status(201).json({ visitId });
  });

  // Beacon de fin (sendBeacon) : toujours 204 (visite inconnue, > 24 h ou autre empreinte : sans effet, pas d'énumération).
  router.post("/visits/:visitId/end", visitLimiter, validate({ params: visitIdParams, body: endVisitBody }), (req, res) => {
    const visit = analyticsEnabled() ? visits.verify((req.validatedParams as VisitIdParams).visitId, requestContext(req)) : null;
    if (visit) visits.end(visit.id, (req.body as EndVisitInput).durationSec);
    res.status(204).end();
  });

  // Parcours (corps ≤ 64 Ko, analysé en amont par app.ts). Session admin, mesure désactivée, visite non vérifiée → 204.
  router.post(
    "/visits/:visitId/events",
    journeyLimiter,
    optionalAuth,
    validate({ params: visitIdParams, body: journeyBody }),
    (req, res) => {
      const visit =
        analyticsEnabled() && !req.admin ? visits.verify((req.validatedParams as VisitIdParams).visitId, requestContext(req)) : null;
      if (visit) journey.record(visit, (req.body as JourneyBody).events);
      res.status(204).end();
    },
  );

  return router;
}

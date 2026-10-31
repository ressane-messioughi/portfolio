import type { Request, RequestHandler } from "express";
import { rateLimit, type RateLimitInfo } from "express-rate-limit";
import type { Config, RateLimitRule } from "../config/env.js";
import { HttpError } from "../utils/HttpError.js";

type LimiterOptions = {
  skipSuccessfulRequests?: boolean;
  skip?: (req: Request) => boolean;
};

export function createLimiter(rule: RateLimitRule, message: string, options: LimiterOptions = {}): RequestHandler {
  return rateLimit({
    windowMs: rule.windowMs,
    limit: rule.max,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    skipSuccessfulRequests: options.skipSuccessfulRequests ?? false,
    ...(options.skip ? { skip: options.skip } : {}),
    handler: (req, res, next) => {
      if (!res.getHeader("Retry-After")) {
        const resetTime = (req as Request & { rateLimit?: RateLimitInfo }).rateLimit?.resetTime;
        const seconds = resetTime ? Math.max(1, Math.ceil((resetTime.getTime() - Date.now()) / 1000)) : Math.ceil(rule.windowMs / 1000);
        res.setHeader("Retry-After", String(seconds));
      }
      next(new HttpError(429, "RATE_LIMITED", message));
    },
  });
}

/**
 * Lectures et présence du chat (polling, ping) : exclues du limiteur global, soumises à `chatPollLimiter`
 * (API v1.4.1 §6 ter). Chemins relatifs au montage `/api`.
 */
export function isChatPollRequest(req: Pick<Request, "method" | "path">): boolean {
  if (req.method === "POST") return /^\/chat\/conversations\/[^/]+\/ping\/?$/.test(req.path);
  if (req.method !== "GET" && req.method !== "HEAD") return false;
  return /^\/chat\/inbox(\/[^/]+)?\/?$/.test(req.path) || /^\/chat\/conversations\/[^/]+\/messages\/?$/.test(req.path);
}

/** v1.8 : POST /api/terminal/history, soumis à `terminalHistoryLimiter`, exclu du global. */
export function isTerminalHistoryPost(req: Pick<Request, "method" | "path">): boolean {
  return req.method === "POST" && /^\/terminal\/history\/?$/.test(req.path);
}

/** v1.10 : POST /api/easter-eggs/:id/hits, soumis à `eggHitLimiter`, exclu du global. */
export function isEggHitPost(req: Pick<Request, "method" | "path">): boolean {
  return req.method === "POST" && /^\/easter-eggs\/[^/]+\/hits\/?$/.test(req.path);
}

/** v1.10 : beacons de visite (début et fin), soumis à `visitLimiter`, exclus du global. */
export function isVisitBeacon(req: Pick<Request, "method" | "path">): boolean {
  return req.method === "POST" && /^\/visits(\/[^/]+\/end)?\/?$/.test(req.path);
}

/** v1.10 : parcours et chunks de replay, soumis à leurs limiteurs, exclus du global. */
export function isJourneyPost(req: Pick<Request, "method" | "path">): boolean {
  return req.method === "POST" && /^\/visits\/[^/]+\/events\/?$/.test(req.path);
}
export function isReplayChunkPost(req: Pick<Request, "method" | "path">): boolean {
  return req.method === "POST" && /^\/replays\/[^/]+\/chunks\/?$/.test(req.path);
}

export type RateLimiters = {
  loginLimiter: RequestHandler;
  contactLimiter: RequestHandler;
  uploadLimiter: RequestHandler;
  globalLimiter: RequestHandler;
  accountLimiter: RequestHandler;
  chatStartLimiter: RequestHandler;
  chatMessageLimiter: RequestHandler;
  chatPollLimiter: RequestHandler;
  terminalHistoryLimiter: RequestHandler;
  browserCheckLimiter: RequestHandler;
  eggHitLimiter: RequestHandler;
  geoLimiter: RequestHandler;
  recommendationLimiter: RequestHandler;
  voiceLimiter: RequestHandler;
  visitLimiter: RequestHandler;
  journeyLimiter: RequestHandler;
  replayLimiter: RequestHandler;
};

/** Fabriques : une instance (et donc un compteur en mémoire) par `createApp`. */
export function createRateLimiters(config: Pick<Config, "rateLimits">): RateLimiters {
  const { login, contact, upload, global, account, chatStart, chatMessage, chatPoll, terminalHistory, browserCheck, eggHit, geo, recommendation, voice, visit, journey, replay } =
    config.rateLimits;
  return {
    loginLimiter: createLimiter(login, "Trop de tentatives de connexion. Réessayez dans quelques minutes.", {
      skipSuccessfulRequests: true,
    }),
    contactLimiter: createLimiter(contact, "Trop de messages envoyés. Réessayez dans quelques minutes."),
    uploadLimiter: createLimiter(upload, "Trop de fichiers téléversés. Réessayez dans quelques minutes."),
    globalLimiter: createLimiter(global, "Trop de requêtes. Réessayez dans quelques minutes.", {
      skip: (req) => isChatPollRequest(req) || isTerminalHistoryPost(req) || isEggHitPost(req) || isVisitBeacon(req) || isJourneyPost(req) || isReplayChunkPost(req),
    }),
    accountLimiter: createLimiter(account, "Trop de tentatives. Réessayez dans quelques minutes.", {
      skipSuccessfulRequests: true,
    }),
    chatStartLimiter: createLimiter(chatStart, "Trop de discussions ouvertes. Réessayez plus tard."),
    chatMessageLimiter: createLimiter(chatMessage, "Trop de messages envoyés. Patientez un instant."),
    chatPollLimiter: createLimiter(chatPoll, "Trop de requêtes. Réessayez dans quelques minutes."),
    terminalHistoryLimiter: createLimiter(terminalHistory, "Trop de requêtes. Réessayez dans quelques minutes."),
    browserCheckLimiter: createLimiter(browserCheck, "Trop de vérifications. Réessayez dans une minute."),
    eggHitLimiter: createLimiter(eggHit, "Trop de requêtes. Réessayez dans quelques minutes."),
    geoLimiter: createLimiter(geo, "Trop de recherches. Réessayez dans une minute."),
    recommendationLimiter: createLimiter(recommendation, "Trop de recommandations envoyées. Réessayez demain."),
    voiceLimiter: createLimiter(voice, "Trop de messages vocaux envoyés. Réessayez demain."),
    visitLimiter: createLimiter(visit, "Trop de requêtes. Réessayez dans quelques minutes."),
    journeyLimiter: createLimiter(journey, "Trop de requêtes. Réessayez dans quelques minutes."),
    replayLimiter: createLimiter(replay, "Trop de requêtes. Réessayez dans quelques minutes."),
  };
}

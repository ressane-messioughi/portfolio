import fs from "node:fs";
import os from "node:os";
import type http from "node:http";
import path from "node:path";
import express from "express";
import helmet from "helmet";
import { pinoHttp } from "pino-http";
import { truncateIp } from "./utils/ipRanges.js";
import type { Config } from "./config/env.js";
import type { Db } from "./db/connection.js";
import { createAuthMiddlewares } from "./middlewares/auth.js";
import { createChatTokenMiddleware } from "./middlewares/chatToken.js";
import { corsMiddleware } from "./middlewares/cors.js";
import { createErrorHandler, notFound } from "./middlewares/errorHandler.js";
import { createRateLimiters } from "./middlewares/rateLimit.js";
import { createFileUpload, maxUploadBytes } from "./middlewares/upload.js";
import { apiRouter } from "./routes/index.js";
import { createAdminService } from "./services/admin.service.js";
import { createBlogService } from "./services/blog.service.js";
import { createChatService } from "./services/chat.service.js";
import { createContactService } from "./services/contact.service.js";
import { createMailer, type Mailer } from "./services/mailer.js";
import { createPushService, withPush } from "./services/push.service.js";
import { sharedGeoLookup } from "./utils/geoip.js";
import { requestContextMiddleware } from "./utils/requestContext.js";
import { createProjectService } from "./services/project.service.js";
import { createProspectService } from "./services/prospect.service.js";
import { createSettingsService } from "./services/settings.service.js";
import { createGithubService } from "./services/github.service.js";
import { createVariantResolver } from "./services/imageVariants.js";
import { createTerminalService } from "./services/terminal.service.js";
import { createVideoService } from "./services/video.service.js";
import { createTrackService } from "./services/track.service.js";
import { createTerminalHistoryService } from "./services/terminalHistory.service.js";
import { createEasterEggService } from "./services/easterEggs.service.js";
import { createVisitService } from "./services/visits.service.js";
import { createJourneyService } from "./services/journey.service.js";
import { createReplayService, CHUNK_MAX_BYTES } from "./services/replay.service.js";
import { createSessionService } from "./services/sessions.service.js";
import type { Analytics } from "./schemas/settings.js";
import { createPlaceService } from "./services/places.service.js";
import { createHintService } from "./services/hints.service.js";
import { createAssistantService } from "./services/assistant.service.js";
import { createGeoService } from "./services/geo.service.js";
import { createRecommendationService } from "./services/recommendations.service.js";
import { createPageService } from "./services/pages.service.js";
import { createComicService } from "./services/comics.service.js";
import { createConnectionService } from "./services/connections.service.js";
import { createTrashService } from "./services/trash.service.js";
import { createVoiceService } from "./services/voice.service.js";
import { createVoiceUpload } from "./middlewares/voiceUpload.js";
import { createBrowserCheckService, realBrowserNet, type BrowserNet } from "./services/browserCheck.service.js";
import { createLogger, type Logger } from "./utils/logger.js";
import { PROJECT_ROOT } from "./utils/paths.js";

export type AppDeps = {
  config: Config;
  /** Base better-sqlite3 déjà migrée. */
  db: Db;
  /** Facultatif : par défaut, construit depuis `config.mail` (désactivé si SMTP absent). */
  mailer?: Mailer;
  logger?: Logger;
  /** v1.7 : appels à api.github.com (mockable ; défaut : fetch global). */
  githubFetch?: typeof fetch;
  /** v1.11 : appels à Nominatim de GET /api/geo/search (mockable ; défaut : fetch global). */
  geoFetch?: typeof fetch;
  /** v1.11 : intervalle minimal entre deux appels à Nominatim (défaut 1000 ms, politique d'usage). */
  geoMinIntervalMs?: number;
  /** v1.9 : DNS + requête épinglée de GET /api/browser/check (mockable ; défaut : réseau réel). */
  browserNet?: BrowserNet;
  /** Dossier du client construit (tests) ; défaut : client/dist. */
  clientDist?: string;
  /** v1.12 : dossier privé des messages vocaux (défaut : `<dossier de DATABASE_PATH>/voice` ; base ":memory:" → dossier temporaire). */
  voiceDir?: string;
  /** Horloge injectable (tests) : fenêtre de notification du chat (15 min), présence (< 30 s), horodatages du chat. */
  now?: () => Date;
};

export { loadConfig, ConfigError, type Config } from "./config/env.js";
export { openDb, type Db } from "./db/connection.js";
export { migrate } from "./db/migrate.js";
export { seed } from "./db/seed.js";
export type { Mailer, MailMessage } from "./services/mailer.js";

const CLIENT_DIST = path.join(PROJECT_ROOT, "client", "dist");
/** v1.12 : micro autorisé pour le site lui-même (Mémo vocal). */
const PERMISSIONS_POLICY = "camera=(), microphone=(self), geolocation=(), payment=(), usb=()";
/**
 * v1.11 : fournisseurs de tuiles des apps Plans et Terre (R-40 : origines exactes, aucun joker).
 * v1.12 : Terre en relief — EOX Sentinel-2 cloudless 2016 et DEM Terrarium (AWS Terrain Tiles).
 */
const MAP_ORIGINS = [
  "https://tiles.openfreemap.org",
  "https://gibs.earthdata.nasa.gov",
  "https://tiles.maps.eox.at",
  "https://elevation-tiles-prod.s3.amazonaws.com",
];
const UPLOADS_CSP = "default-src 'none'; frame-ancestors 'self'; sandbox";

/**
 * v1.9 : fichiers RÉELLEMENT servis sous /uploads et /assets cadrables par le portfolio seul (CV PDF, Aperçu).
 * Appelé depuis `setHeaders` d'express.static, donc jamais sur un 404 ni sur la SPA (audit S1) : 'none' / DENY.
 */
function allowSameOriginFraming(res: http.ServerResponse): void {
  const csp = res.getHeader("Content-Security-Policy");
  if (typeof csp === "string") res.setHeader("Content-Security-Policy", csp.replace("frame-ancestors 'none'", "frame-ancestors 'self'"));
  res.setHeader("X-Frame-Options", "SAMEORIGIN");
}

type StaticError = Error & { status?: number; statusCode?: number; headers?: Record<string, string> };

/**
 * Erreurs de `express.static` sur /uploads et /assets : 416 statique (sans JSON) ; fichier absent → 404 JSON
 * immédiat, sans repli vers la SPA (audit S1) ; le reste (405…) → gestionnaire d'erreurs.
 */
const staticErrors: express.ErrorRequestHandler = (err: StaticError, req, res, next) => {
  const status = err.status ?? err.statusCode;
  if (status === 416) {
    if (err.headers) res.set(err.headers);
    res.status(416).end();
    return;
  }
  if (status === 404) {
    notFound(req, res, next);
    return;
  }
  next(err);
};

/** Construit l'application Express sans écouter de port. */
export function createApp({
  config,
  db,
  mailer: injectedMailer,
  logger: injectedLogger,
  now,
  githubFetch,
  geoFetch,
  geoMinIntervalMs,
  browserNet,
  voiceDir,
  clientDist = CLIENT_DIST,
}: AppDeps): express.Express {
  const logger = injectedLogger ?? createLogger(config);
  const baseMailer = injectedMailer ?? createMailer(config.mail, logger, config.timezone);
  // v1.13 : chaque notification e-mail part aussi en push sur les appareils de l'admin.
  const push = createPushService(db, config.push, { logger, ...(now ? { now } : {}) });
  const mailer = withPush(baseMailer, push);

  // v1.4 : le compte admin vit en base ; amorcé depuis ADMIN_* si la table est vide, ensuite la base fait foi.
  const admin = createAdminService(db, config.auth);
  if (admin.bootstrap(config.admin).created) logger.info({ email: config.admin.email }, "compte admin amorcé depuis l'environnement");

  const { requireAdmin, optionalAuth } = createAuthMiddlewares(config, admin);
  const { globalLimiter, ...limiters } = createRateLimiters(config);
  const fileUpload = createFileUpload(config);
  const chat = createChatService(db, mailer, { timezone: config.timezone, logger, ...(now ? { now } : {}) });
  const chatToken = createChatTokenMiddleware(chat);

  const variants = createVariantResolver(config.uploadDir);
  // v1.10 (API §6 undecies) : mesure d'audience, sel quotidien en base.
  const visits = createVisitService(db, {
    timezone: config.timezone,
    portfolioOrigins: config.corsOrigins,
    geo: sharedGeoLookup(config.mail.geoipDbPath),
    ...(now ? { now } : {}),
  });
  const journey = createJourneyService(db, now ? { now } : {});
  const replay = createReplayService(db, now ? { now } : {});
  const terminalHistory = createTerminalHistoryService(db, { timezone: config.timezone, ...(now ? { now } : {}) });
  /** Purges de conservation (démarrage, 24 h, réduction d'une durée dans les réglages). */
  const purgeAnalytics = (a: Analytics): Record<string, number> => ({
    visits: visits.purgeExpired(a.retentionMonths),
    journeyEvents: journey.purgeOlderThan(a.historyRetentionDays),
    terminalHistory: terminalHistory.purgeOlderThan(a.historyRetentionDays),
    replayChunks: replay.purgeOlderThan(a.replayRetentionDays) + replay.enforceQuota(a.replayQuotaMb),
  });
  // Réduire une durée de conservation purge immédiatement (analytics v1.10, recommandations rejetées v1.11).
  const settings = createSettingsService(db, variants, {
    onAnalyticsReduced: (next) => void purgeAnalytics(next),
    onRecommendationsReduced: (days) => void recommendations.purgeRejected(days),
    onVoiceRetentionReduced: (days) => void voice.purgeOlderThan(days),
  });
  const recommendations = createRecommendationService({
    db,
    mailer,
    settings: () => settings.get().recommendations,
    adminUrl: config.corsOrigins[0] ? `${config.corsOrigins[0]}/#/admin` : null, // R-52 : sans jeton
    logger,
    ...(now ? { now } : {}),
  });
  const voice = createVoiceService({
    db,
    mailer,
    dir:
      voiceDir ??
      (config.databasePath === ":memory:"
        ? fs.mkdtempSync(path.join(os.tmpdir(), "portfolio-voice-"))
        : path.join(path.dirname(config.databasePath), "voice")),
    settings: () => settings.get().voice,
    adminUrl: config.corsOrigins[0] ? `${config.corsOrigins[0]}/#/admin` : null, // sans jeton
    logger,
    ...(now ? { now } : {}),
  });
  const services = {
    projects: createProjectService(db, variants),
    blog: createBlogService(db, variants),
    contact: createContactService(db, mailer, logger),
    prospects: createProspectService(db, config.timezone),
    settings,
    admin,
    chat,
    terminal: createTerminalService(db),
    github: createGithubService({ config: config.github, fetch: githubFetch ?? fetch, logger, ...(now ? { now } : {}) }),
    videos: createVideoService(db, variants),
    tracks: createTrackService(db, variants),
    terminalHistory,
    easterEggs: createEasterEggService(db, now ? { now } : {}),
    visits,
    journey,
    replay,
    sessions: createSessionService(db, { journey, replay }),
    places: createPlaceService(db, now ? { now } : {}),
    hints: createHintService(db, now ? { now } : {}),
    assistant: createAssistantService(db, now ? { now } : {}),
    geo: createGeoService({
      fetch: geoFetch ?? fetch,
      logger,
      ...(now ? { now } : {}),
      ...(geoMinIntervalMs !== undefined ? { minIntervalMs: geoMinIntervalMs } : {}),
    }),
    recommendations,
    pages: createPageService(db, variants),
    comics: createComicService(db, variants),
    connections: createConnectionService(db),
    trash: createTrashService(db),
    voice,
    browserCheck: createBrowserCheckService({
      net: browserNet ?? realBrowserNet,
      portfolioOrigins: config.corsOrigins,
      logger,
      ...(now ? { now: () => now().getTime() } : {}),
    }),
  };

  // v1.10 : conservation réglable (analytics) — visites, parcours, historique Terminal (v1.8), replays + quota global ;
  // au démarrage puis toutes les 24 h. Sel du jour en mémoire, renouvelé à minuit (APP_TIMEZONE) : jours passés réduits (R-01).
  // Minuteries `unref` : ne retiennent jamais le process.
  const runPurges = (): void => {
    try {
      const current = services.settings.get();
      const deleted = {
        ...purgeAnalytics(current.analytics),
        recommendations: services.recommendations.purgeRejected(current.recommendations.rejectedRetentionDays),
        voiceMessages: services.voice.purgeOlderThan(current.voice.retentionDays),
      };
      if (Object.values(deleted).some((n) => n > 0)) logger.info({ deleted }, "données au-delà de la durée de conservation supprimées");
    } catch (err) {
      logger.error({ err }, "purge de conservation en échec");
    }
  };
  const rotateDay = (): void => {
    try {
      visits.rotate();
    } catch (err) {
      logger.error({ err }, "rotation quotidienne des visites en échec");
    }
    setTimeout(rotateDay, visits.msUntilNextDay()).unref();
  };
  visits.init();
  runPurges();
  setInterval(runPurges, 24 * 60 * 60 * 1000).unref();
  setTimeout(rotateDay, visits.msUntilNextDay()).unref();

  const app = express();
  app.disable("x-powered-by");
  // Derrière Nginx : l'IP client vient de X-Forwarded-For (limites de débit). TRUST_PROXY, "loopback" par défaut.
  app.set("trust proxy", config.trustProxy);
  // IP réelle, navigateur et heure de la requête, repris dans les e-mails de notification (bloc « Visiteur »).
  app.use(requestContextMiddleware);

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: "same-site" },
      xFrameOptions: { action: "deny" },
      contentSecurityPolicy: {
        useDefaults: true,
        directives: {
          // v1.11 (R-40) : tuiles OpenFreeMap et NASA GIBS, origines exactes (img-src garde https: pour les images du site).
          "img-src": ["'self'", "data:", "blob:", "https:", ...MAP_ORIGINS],
          // v1.8.1 : polices auto-hébergées (@fontsource), plus aucune source Google Fonts.
          // v1.9 : badge LinkedIn officiel (chargé par le client après consentement).
          // v1.9.1 : + JSONP du badge (chemin exact, pas la variante linkedin-ei) et ses feuilles de style.
          "script-src": ["'self'", "https://platform.linkedin.com/badges/js/profile.js", "https://badges.linkedin.com/profile"],
          "style-src": ["'self'", "'unsafe-inline'", "https://platform.linkedin.com", "https://static.licdn.com"],
          "font-src": ["'self'", "data:"],
          "connect-src": ["'self'", ...config.corsOrigins, ...MAP_ORIGINS],
          "worker-src": ["'self'", "blob:"],
          // v1.6 : vidéos de fond (uploads ou https), v1.7.1 audio ; PDF dans une iframe de même origine.
          "media-src": ["'self'", "https:"],
          // v1.9 : Safari = navigateur (iframe sandboxée, sites vérifiés par /api/browser/check) ; http: refusé.
          "frame-src": ["'self'", "https:"],
          // v1.9 : l'application ne peut jamais être cadrée (/uploads et /assets : 'self', voir allowSameOriginFraming).
          "frame-ancestors": ["'none'"],
        },
      },
    }),
  );
  // Fonctions navigateur inutiles au site désactivées (plein écran conservé : commande Terminal `fullscreen`).
  app.use((_req, res, next) => {
    res.setHeader("Permissions-Policy", PERMISSIONS_POLICY);
    next();
  });
  app.use(corsMiddleware(config));
  // v1.10 : limites propres, analysées AVANT le parseur global (qui ignore ensuite un corps déjà lu).
  app.use(/^\/api\/visits\/[^/]+\/events\/?$/, express.json({ limit: "64kb" }));
  app.use(/^\/api\/replays\/[^/]+\/chunks\/?$/, express.raw({ type: () => true, limit: CHUNK_MAX_BYTES }));
  app.use(express.json({ limit: "1mb" }));
  // v1.8 : POST /api/terminal/history jamais journalisé (aucune IP ni user-agent conservé, même dans les logs).
  app.use(
    pinoHttp({
      logger,
      // v1.9 (audit S-01/S-02) : journal minimal — id, méthode, chemin (sans query), statut, durée, IP tronquée.
      // Ni en-têtes (JWT, X-Chat-Token, cookies), ni corps, ni user-agent, ni port source.
      serializers: {
        req: (req: { id?: unknown; method?: string; url?: string; raw?: { ip?: string } }) => ({
          id: req.id,
          method: req.method,
          path: (req.url ?? "").split("?")[0],
          ip: truncateIp(req.raw?.ip),
        }),
        res: (res: { statusCode?: number }) => ({ statusCode: res.statusCode }),
      },
      autoLogging: {
        ignore: (req) =>
          req.url === "/api/health" ||
          (req.method === "POST" && /^\/api\/terminal\/history\/?(\?|$)/.test(req.url ?? "")) ||
          // v1.10 : routes publiques des visites jamais journalisées (beacons, résumé).
          (req.method === "POST" && /^\/api\/visits(\/[^/?]+\/(end|events))?\/?(\?|$)/.test(req.url ?? "")) ||
          (req.method === "POST" && /^\/api\/replays\/[^/?]+\/chunks\/?(\?|$)/.test(req.url ?? "")) ||
          /^\/api\/visits\/summary\/?(\?|$)/.test(req.url ?? ""),
      },
    }),
  );
  app.use("/api", globalLimiter);

  app.use(
    "/api",
    apiRouter({
      config,
      db,
      mailer: baseMailer,
      push,
      services,
      middlewares: { ...limiters, requireAdmin, optionalAuth, fileUpload, chatToken, voiceUpload: createVoiceUpload() },
    }),
  );

  // v1.6 : Range natif d'express.static (206 / Accept-Ranges) ; 416 renvoyé sans corps JSON ; PDF affichables inline.
  app.use(
    "/uploads",
    express.static(config.uploadDir, {
      index: false,
      dotfiles: "deny",
      fallthrough: false,
      maxAge: "365d",
      immutable: true,
      setHeaders: (res, filePath) => {
        allowSameOriginFraming(res);
        if (filePath.toLowerCase().endsWith(".pdf")) {
          res.setHeader("Content-Disposition", "inline");
          return;
        }
        // Fichier déposé ouvert directement : aucun script ni ressource, origine opaque.
        res.setHeader("Content-Security-Policy", UPLOADS_CSP);
      },
    }),
    staticErrors,
  );

  if (config.serveClient && fs.existsSync(clientDist)) {
    // /assets : fichier présent ou 404 (jamais la SPA) ; seul un fichier servi est cadrable en 'self'.
    app.use(
      "/assets",
      express.static(path.join(clientDist, "assets"), {
        index: false,
        dotfiles: "deny",
        fallthrough: false,
        redirect: false,
        maxAge: "1h",
        setHeaders: allowSameOriginFraming,
      }),
      staticErrors,
    );
    // Reste du client (favicon, index.html…) : en-têtes de l'application, frame-ancestors 'none' + DENY.
    app.use(express.static(clientDist, { index: false, maxAge: "1h" }));
    // Fallback SPA : toute requête GET/HEAD hors /api, /uploads et /assets renvoie index.html.
    app.use((req, res, next) => {
      const isReserved = /^\/(api|uploads|assets)(\/|$)/i.test(req.path);
      if ((req.method !== "GET" && req.method !== "HEAD") || isReserved) {
        next();
        return;
      }
      res.sendFile(path.join(clientDist, "index.html"));
    });
  } else if (config.serveClient) {
    logger.warn({ dir: clientDist }, "SERVE_CLIENT=true mais client/dist est introuvable (lancer npm run build)");
  }

  app.use(notFound);
  app.use(createErrorHandler({ uploadMaxBytes: maxUploadBytes(config) }));

  return app;
}

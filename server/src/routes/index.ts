import { Router, type RequestHandler } from "express";
import type { Config } from "../config/env.js";
import type { Db } from "../db/connection.js";
import type { RateLimiters } from "../middlewares/rateLimit.js";
import type { AdminService } from "../services/admin.service.js";
import type { BlogService } from "../services/blog.service.js";
import type { ChatService } from "../services/chat.service.js";
import type { ContactService } from "../services/contact.service.js";
import type { Mailer } from "../services/mailer.js";
import type { ProjectService } from "../services/project.service.js";
import type { ProspectService } from "../services/prospect.service.js";
import type { SettingsService } from "../services/settings.service.js";
import type { GithubService } from "../services/github.service.js";
import type { TerminalService } from "../services/terminal.service.js";
import type { VideoService } from "../services/video.service.js";
import type { TrackService } from "../services/track.service.js";
import type { TerminalHistoryService } from "../services/terminalHistory.service.js";
import { authRouter } from "./auth.js";
import { blogRouter } from "./blog.js";
import { chatRouter } from "./chat.js";
import { contactRouter } from "./contact.js";
import { healthRouter } from "./health.js";
import { projectsRouter } from "./projects.js";
import { prospectsRouter } from "./prospects.js";
import { settingsRouter } from "./settings.js";
import { terminalRouter } from "./terminal.js";
import { githubRouter } from "./github.js";
import { browserRouter } from "./browser.js";
import type { BrowserCheckService } from "../services/browserCheck.service.js";
import { videosRouter } from "./videos.js";
import { tracksRouter } from "./tracks.js";
import { terminalHistoryRouter } from "./terminalHistory.js";
import { uploadsRouter } from "./uploads.js";
import { easterEggsRouter } from "./easterEggs.js";
import { visitsRouter } from "./visits.js";
import type { EasterEggService } from "../services/easterEggs.service.js";
import type { VisitService } from "../services/visits.service.js";
import type { JourneyService } from "../services/journey.service.js";
import type { ReplayService } from "../services/replay.service.js";
import type { SessionService } from "../services/sessions.service.js";
import { replaysRouter } from "./replays.js";
import { sessionsRouter } from "./sessions.js";
import { privacyRouter } from "./privacy.js";
import { placesRouter } from "./places.js";
import { hintsRouter } from "./hints.js";
import { assistantRouter } from "./assistant.js";
import { geoRouter } from "./geo.js";
import { recommendationsRouter } from "./recommendations.js";
import { originCheck } from "../middlewares/originCheck.js";
import type { PlaceService } from "../services/places.service.js";
import type { HintService } from "../services/hints.service.js";
import type { AssistantService } from "../services/assistant.service.js";
import type { GeoService } from "../services/geo.service.js";
import type { RecommendationService } from "../services/recommendations.service.js";
import { pagesRouter } from "./pages.js";
import { comicsRouter } from "./comics.js";
import { connectionsRouter } from "./connections.js";
import { trashRouter } from "./trash.js";
import { voiceRouter } from "./voice.js";
import type { PageService } from "../services/pages.service.js";
import type { ComicService } from "../services/comics.service.js";
import type { ConnectionService } from "../services/connections.service.js";
import type { TrashService } from "../services/trash.service.js";
import type { VoiceService } from "../services/voice.service.js";
import { pushRouter } from "./push.js";
import { calendarRouter } from "./calendar.js";
import { createCalendarService } from "../services/calendar.service.js";
import { withPush } from "../services/push.service.js";
import { createLimiter } from "../middlewares/rateLimit.js";
import { sharedGeoLookup } from "../utils/geoip.js";
import { browserFamily } from "../utils/userAgent.js";
import type { PushService } from "../services/push.service.js";

export type ApiRouterDeps = {
  config: Config;
  db: Db;
  mailer: Mailer;
  services: {
    projects: ProjectService;
    blog: BlogService;
    contact: ContactService;
    prospects: ProspectService;
    settings: SettingsService;
    admin: AdminService;
    chat: ChatService;
    terminal: TerminalService;
    github: GithubService;
    videos: VideoService;
    tracks: TrackService;
    terminalHistory: TerminalHistoryService;
    browserCheck: BrowserCheckService;
    easterEggs: EasterEggService;
    visits: VisitService;
    journey: JourneyService;
    replay: ReplayService;
    sessions: SessionService;
    places: PlaceService;
    hints: HintService;
    assistant: AssistantService;
    geo: GeoService;
    recommendations: RecommendationService;
    pages: PageService;
    comics: ComicService;
    connections: ConnectionService;
    trash: TrashService;
    voice: VoiceService;
  };
  push: PushService;
  middlewares: Omit<RateLimiters, "globalLimiter"> & {
    requireAdmin: RequestHandler;
    optionalAuth: RequestHandler;
    fileUpload: RequestHandler;
    chatToken: RequestHandler;
    voiceUpload: RequestHandler;
  };
};

/** Toutes les routes `/api/*`. */
export function apiRouter({ config, db, mailer, push, services, middlewares: m }: ApiRouterDeps): Router {
  const router = Router();
  router.use("/health", healthRouter({ db, mailer }));
  // v1.13 : notifications push de l'admin.
  router.use(
    "/push",
    pushRouter({
      push,
      requireAdmin: m.requireAdmin,
      optionalAuth: m.optionalAuth,
      eventLimiter: createLimiter({ windowMs: 10 * 60_000, max: 10 }, "Trop de requêtes. Réessayez dans quelques minutes."),
    }),
  );
  // v1.13 : Calendrier (réservation de créneaux) ; e-mail + push à chaque rendez-vous.
  router.use(
    "/calendar",
    calendarRouter({
      calendar: createCalendarService(db, withPush(mailer, push), { timezone: config.timezone }),
      requireAdmin: m.requireAdmin,
      bookLimiter: createLimiter({ windowMs: 60 * 60_000, max: 5 }, "Trop de réservations. Réessayez plus tard."),
      originCheck: originCheck(config.corsOrigins, { requireOrigin: true }),
    }),
  );
  const geoOf = sharedGeoLookup(config.mail.geoipDbPath);
  // v1.11 (§6 quattuordecies).
  router.use("/places", placesRouter({ places: services.places, requireAdmin: m.requireAdmin, optionalAuth: m.optionalAuth }));
  router.use("/hints", hintsRouter({ hints: services.hints, requireAdmin: m.requireAdmin, optionalAuth: m.optionalAuth }));
  router.use("/assistant", assistantRouter({ assistant: services.assistant, requireAdmin: m.requireAdmin, optionalAuth: m.optionalAuth }));
  router.use("/geo", geoRouter({ geo: services.geo, geoLimiter: m.geoLimiter, originCheck: originCheck(config.corsOrigins) }));
  router.use(
    "/recommendations",
    recommendationsRouter({
      recommendations: services.recommendations,
      requireAdmin: m.requireAdmin,
      optionalAuth: m.optionalAuth,
      originCheck: originCheck(config.corsOrigins, { requireOrigin: true }),
      recommendationLimiter: m.recommendationLimiter,
    }),
  );
  // v1.12 (§6 quindecies).
  router.use("/pages", pagesRouter({ pages: services.pages, requireAdmin: m.requireAdmin, optionalAuth: m.optionalAuth }));
  router.use("/comics", comicsRouter({ comics: services.comics, requireAdmin: m.requireAdmin, optionalAuth: m.optionalAuth }));
  router.use("/connections", connectionsRouter({ connections: services.connections, requireAdmin: m.requireAdmin }));
  router.use("/trash", trashRouter({ trash: services.trash, requireAdmin: m.requireAdmin, optionalAuth: m.optionalAuth }));
  router.use(
    "/voice-messages",
    voiceRouter({
      voice: services.voice,
      requireAdmin: m.requireAdmin,
      originCheck: originCheck(config.corsOrigins, { requireOrigin: true }),
      voiceLimiter: m.voiceLimiter,
      voiceUpload: m.voiceUpload,
    }),
  );
  router.use(
    "/auth",
    authRouter({
      config,
      admin: services.admin,
      requireAdmin: m.requireAdmin,
      loginLimiter: m.loginLimiter,
      accountLimiter: m.accountLimiter,
    }),
  );
  router.use(
    "/projects",
    projectsRouter({ projects: services.projects, requireAdmin: m.requireAdmin, optionalAuth: m.optionalAuth }),
  );
  router.use(
    "/uploads",
    uploadsRouter({ requireAdmin: m.requireAdmin, uploadLimiter: m.uploadLimiter, fileUpload: m.fileUpload }),
  );
  router.use("/blog", blogRouter({ blog: services.blog, requireAdmin: m.requireAdmin, optionalAuth: m.optionalAuth }));
  router.use(
    "/contact",
    contactRouter({ contact: services.contact, requireAdmin: m.requireAdmin, contactLimiter: m.contactLimiter }),
  );
  router.use("/prospects", prospectsRouter({ prospects: services.prospects, requireAdmin: m.requireAdmin }));
  router.use("/settings", settingsRouter({ settings: services.settings, requireAdmin: m.requireAdmin }));
  router.use(
    "/terminal",
    terminalHistoryRouter({
      history: services.terminalHistory,
      requireAdmin: m.requireAdmin,
      terminalHistoryLimiter: m.terminalHistoryLimiter,
      visits: services.visits,
    }),
  );
  router.use(
    "/terminal",
    terminalRouter({ terminal: services.terminal, requireAdmin: m.requireAdmin, optionalAuth: m.optionalAuth }),
  );
  router.use(
    "/easter-eggs",
    easterEggsRouter({
      eggs: services.easterEggs,
      requireAdmin: m.requireAdmin,
      optionalAuth: m.optionalAuth,
      eggHitLimiter: m.eggHitLimiter,
    }),
  );
  router.use(
    visitsRouter({
      visits: services.visits,
      analyticsEnabled: () => services.settings.get().analytics.enabled,
      requireAdmin: m.requireAdmin,
      optionalAuth: m.optionalAuth,
      visitLimiter: m.visitLimiter,
      journeyLimiter: m.journeyLimiter,
      journey: services.journey,
      onVisit: (input, ctx) => {
        const geo = ctx.ip ? geoOf(ctx.ip) : null;
        const where = [geo?.city, geo?.country].filter(Boolean).join(", ");
        const device = { desktop: "ordinateur", ipad: "iPad", iphone: "iPhone" }[input.layout];
        void push.notify({
          title: "Nouvelle visite",
          body: [where || "Lieu inconnu", device, browserFamily(ctx.userAgent)].filter(Boolean).join(" · "),
          url: "/#/admin/visites",
          event: "visit",
        });
      },
    }),
  );
  router.use(
    replaysRouter({
      replay: services.replay,
      sessions: services.sessions,
      visits: services.visits,
      analytics: () => services.settings.get().analytics,
      requireAdmin: m.requireAdmin,
      optionalAuth: m.optionalAuth,
      replayLimiter: m.replayLimiter,
    }),
  );
  router.use("/sessions", sessionsRouter({ sessions: services.sessions, requireAdmin: m.requireAdmin }));
  router.use("/privacy", privacyRouter({ settings: services.settings, requireAdmin: m.requireAdmin }));
  router.use("/github", githubRouter({ github: services.github }));
  router.use("/browser", browserRouter({ browserCheck: services.browserCheck, browserCheckLimiter: m.browserCheckLimiter }));
  router.use(
    "/videos",
    videosRouter({ videos: services.videos, requireAdmin: m.requireAdmin, optionalAuth: m.optionalAuth }),
  );
  router.use(
    "/tracks",
    tracksRouter({ tracks: services.tracks, requireAdmin: m.requireAdmin, optionalAuth: m.optionalAuth }),
  );
  router.use(
    "/chat",
    chatRouter({
      chat: services.chat,
      requireAdmin: m.requireAdmin,
      chatToken: m.chatToken,
      chatStartLimiter: m.chatStartLimiter,
      chatMessageLimiter: m.chatMessageLimiter,
      chatPollLimiter: m.chatPollLimiter,
    }),
  );
  return router;
}

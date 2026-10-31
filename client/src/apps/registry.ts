import type { ComponentType } from "react";
import { PROJECTS_PATH } from "@/api/projects";
import { preloadable } from "@/lib/preloadable";
import { games } from "./games";
import type { AppDefinition, AppId, AppProps } from "./types";
// v1.11 — icônes originales des apps de l'agent `apps` (URL résolues par Vite).
import mapsIcon from "./maps/icon.svg";
import earthIcon from "./earth/icon.svg";
import skullIcon from "./skull/icon.svg";
import assistantIcon from "./assistant/icon.svg";
import notesIcon from "./notes/icon.svg";
import bookIcon from "./book/icon.svg";

export type { AppDefinition, AppId, AppProps } from "./types";

/** Icône du dossier « Jeux » (dossier Finder violet avec manette, dessin original). */
const GAMES_FOLDER_ICON = "/icons/games.svg";

/** Composant chargé à la demande + préchargement du même chunk (lien profond, cf. lib/preloadable). */
function lazyApp(loader: () => Promise<{ default: ComponentType<AppProps> }>) {
  const component = preloadable(async () => (await loader()).default);
  return { component, preload: component.preload };
}

export const apps: AppDefinition[] = [
  {
    id: "projects",
    title: "Projets",
    icon: "/icons/projects.svg",
    ...lazyApp(() => import("./projects/ProjectsApp")),
    defaultSize: { w: 980, h: 640 },
    minSize: { w: 560, h: 360 },
    sidebar: 190,
    showInDock: true,
    hashSlug: "projets",
    prefetch: PROJECTS_PATH,
  },
  {
    id: "cv",
    title: "CV",
    icon: "/icons/cv.svg",
    windowTitle: "CV-MESSIOUGHI-RESSANE.pdf",
    menuTitle: "Aperçu",
    ...lazyApp(() => import("./cv/CvApp")),
    defaultSize: { w: 980, h: 720 },
    minSize: { w: 560, h: 380 },
    sidebar: 168,
    showInDock: true,
    hashSlug: "cv",
  },
  {
    id: "blog",
    title: "Blog",
    icon: "/icons/blog.svg",
    ...lazyApp(() => import("./blog/BlogApp")),
    defaultSize: { w: 1040, h: 680 },
    minSize: { w: 420, h: 360 },
    sidebar: 200,
    sidebarBreakpoint: 640,
    showInDock: true,
    hashSlug: "blog",
  },
  {
    id: "messages",
    title: "Messages",
    icon: "/icons/messages.svg",
    ...lazyApp(() => import("./messages/MessagesApp")),
    defaultSize: { w: 820, h: 600 },
    minSize: { w: 360, h: 420 },
    sidebar: 240,
    sidebarBreakpoint: 640,
    showInDock: true,
    hashSlug: "messages",
    replayBlocked: true,
  },
  {
    id: "contact",
    title: "Contact",
    icon: "/icons/contact.svg",
    ...lazyApp(() => import("./contact/ContactApp")),
    defaultSize: { w: 860, h: 600 },
    minSize: { w: 380, h: 420 },
    sidebar: 200,
    sidebarBreakpoint: 640,
    showInDock: true,
    hashSlug: "contact",
    replayBlocked: true,
  },
  {
    id: "terminal",
    title: "Terminal",
    icon: "/icons/terminal.svg",
    ...lazyApp(() => import("./terminal/TerminalApp")),
    defaultSize: { w: 720, h: 460 },
    minSize: { w: 380, h: 240 },
    showInDock: true,
    hashSlug: "terminal",
  },
  {
    id: "safari",
    title: "Safari",
    icon: "/icons/safari.svg",
    ...lazyApp(() => import("./safari/SafariApp")),
    defaultSize: { w: 1080, h: 720 },
    minSize: { w: 480, h: 360 },
    showInDock: true,
    toolbar: "unified",
    hashSlug: "safari",
  },
  {
    id: "quicktime",
    title: "QuickTime Player",
    icon: "/icons/quicktime.svg",
    ...lazyApp(() => import("./quicktime/QuickTimeApp")),
    defaultSize: { w: 960, h: 600 },
    minSize: { w: 420, h: 300 },
    sidebar: 220,
    sidebarBreakpoint: 700,
    showInDock: true,
    hashSlug: "quicktime",
  },
  {
    id: "music",
    title: "Musique",
    icon: "/icons/music.svg",
    ...lazyApp(() => import("./music/MusicApp")),
    defaultSize: { w: 900, h: 600 },
    minSize: { w: 420, h: 420 },
    showInDock: true,
    hashSlug: "musique",
  },
  {
    id: "arcade",
    title: "Jeux",
    icon: GAMES_FOLDER_ICON,
    ...lazyApp(() => import("./arcade/ArcadeApp")),
    defaultSize: { w: 620, h: 360 },
    minSize: { w: 340, h: 260 },
    showInDock: false,
    hashSlug: "jeux",
  },
  ...games,
  {
    id: "preview",
    title: "Aperçu",
    icon: "/icons/cv.svg",
    ...lazyApp(() => import("./preview/PreviewApp")),
    defaultSize: { w: 820, h: 640 },
    minSize: { w: 360, h: 300 },
    showInDock: false,
    hashSlug: "apercu",
  },
  {
    id: "about",
    title: "À propos",
    icon: "/icons/about.svg",
    ...lazyApp(() => import("./about/AboutApp")),
    defaultSize: { w: 600, h: 640 },
    minSize: { w: 360, h: 380 },
    showInDock: false,
    hashSlug: "a-propos",
  },
  {
    id: "privacy",
    title: "Confidentialité",
    icon: "/icons/privacy.svg",
    ...lazyApp(() => import("./privacy/PrivacyApp")),
    defaultSize: { w: 620, h: 600 },
    minSize: { w: 360, h: 360 },
    showInDock: false,
    hashSlug: "confidentialite",
  },
  // ─── v1.11 : apps chargées à la demande (maplibre et three seulement à l'ouverture) ───
  {
    id: "maps",
    title: "Plans",
    icon: mapsIcon,
    ...lazyApp(() => import("./maps/MapsApp")),
    defaultSize: { w: 1100, h: 700 },
    minSize: { w: 560, h: 400 },
    sidebar: 240,
    showInDock: true,
    hashSlug: "plans",
  },
  {
    id: "earth",
    title: "Terre",
    icon: earthIcon,
    ...lazyApp(() => import("./earth/EarthApp")),
    defaultSize: { w: 1000, h: 680 },
    minSize: { w: 480, h: 380 },
    showInDock: false,
    hashSlug: "terre",
  },
  {
    id: "skull",
    title: "Bras et main",
    icon: skullIcon,
    ...lazyApp(() => import("./skull/SkullApp")),
    defaultSize: { w: 1000, h: 640 },
    minSize: { w: 520, h: 380 },
    sidebar: 220,
    showInDock: false,
    hashSlug: "bras-et-main",
  },
  {
    id: "assistant",
    title: "Ressane Code",
    icon: assistantIcon,
    ...lazyApp(() => import("./assistant/AssistantApp")),
    defaultSize: { w: 860, h: 560 },
    minSize: { w: 480, h: 320 },
    showInDock: false,
    hashSlug: "assistant",
  },
  {
    id: "notes",
    title: "Notes",
    icon: notesIcon,
    ...lazyApp(() => import("./notes/NotesApp")),
    defaultSize: { w: 1080, h: 680 },
    minSize: { w: 520, h: 400 },
    sidebar: 190,
    sidebarBreakpoint: 820,
    showInDock: true,
    hashSlug: "notes",
  },
  // v1.12 (§6 quindecies) : Livre (agent apps), Corbeille Finder, Mémo vocal. v1.13 : app Pages retirée (blocs dans Blog et Projets).
  {
    id: "book",
    title: "Livre",
    icon: bookIcon,
    ...lazyApp(() => import("./book/BookApp")),
    defaultSize: { w: 1100, h: 760 },
    minSize: { w: 560, h: 420 },
    showInDock: false,
    hashSlug: "livre",
  },
  {
    id: "trash",
    title: "Corbeille",
    icon: "/icons/trash.svg",
    ...lazyApp(() => import("./trash/TrashApp")),
    prefetch: "/api/trash",
    defaultSize: { w: 860, h: 520 },
    minSize: { w: 480, h: 320 },
    sidebar: 180,
    sidebarBreakpoint: 620,
    toolbar: "unified",
    showInDock: false,
    hashSlug: "corbeille",
  },
  {
    id: "voice",
    title: "Mémo vocal",
    icon: "/icons/voice.svg",
    ...lazyApp(() => import("./voice/VoiceApp")),
    defaultSize: { w: 420, h: 560 },
    minSize: { w: 360, h: 480 },
    showInDock: false,
    hashSlug: "memo-vocal",
    replayBlocked: true,
  },
  // v1.13 : Calculatrice (calculs secrets → easter eggs) et traducteur binaire.
  {
    id: "calculator",
    title: "Calculatrice",
    icon: "/icons/calculator.svg",
    ...lazyApp(() => import("./calculator/CalculatorApp")),
    defaultSize: { w: 320, h: 600 },
    minSize: { w: 260, h: 480 },
    showInDock: false,
    hashSlug: "calculatrice",
  },
  {
    id: "binary",
    title: "Binaire",
    icon: "/icons/binary.svg",
    ...lazyApp(() => import("./binary/BinaryApp")),
    defaultSize: { w: 760, h: 620 },
    minSize: { w: 380, h: 420 },
    showInDock: false,
    hashSlug: "binaire",
  },  // v1.13 : Calendrier — réserver un créneau (géré dans Admin › Calendrier).
  {
    id: "calendar",
    title: "Calendrier",
    icon: "/icons/calendar.svg",
    ...lazyApp(() => import("./calendar/CalendarApp")),
    defaultSize: { w: 820, h: 560 },
    minSize: { w: 360, h: 440 },
    showInDock: false,
    hashSlug: "calendrier",
  },

  {
    id: "login",
    title: "Connexion",
    icon: "/icons/login.svg",
    ...lazyApp(() => import("./login/LoginApp")),
    defaultSize: { w: 380, h: 440 },
    minSize: { w: 340, h: 400 },
    showInDock: false,
    hashSlug: "connexion",
    replayBlocked: true,
  },
  {
    id: "admin",
    title: "Réglages",
    icon: "/icons/admin.svg",
    ...lazyApp(() => import("./admin/AdminApp")),
    defaultSize: { w: 1120, h: 720 },
    minSize: { w: 640, h: 440 },
    sidebar: 220,
    sidebarBreakpoint: 640,
    // v1.11 : barre unifiée façon Réglages Système (‹ › et titre de la section).
    toolbar: "unified",
    requiresAuth: true,
    showInDock: true,
    hashSlug: "admin",
    replayBlocked: true,
  },
];

const byId = new Map<AppId, AppDefinition>(apps.map((app) => [app.id, app]));

export function getApp(id: AppId): AppDefinition {
  const app = byId.get(id);
  if (!app) throw new Error(`Application inconnue : ${id}`);
  return app;
}

export function findAppByHashSlug(slug: string): AppDefinition | undefined {
  return apps.find((app) => app.hashSlug === slug);
}

/** Applications visibles (Dock, grille mobile) selon l'état de connexion. */
export function visibleApps(authenticated: boolean): AppDefinition[] {
  return apps.filter((app) => !app.requiresAuth || authenticated);
}

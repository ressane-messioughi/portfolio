import type { ComponentType } from "react";

export type AppId =
  | "projects"
  | "cv"
  | "contact"
  | "blog"
  | "messages"
  | "about"
  | "privacy"
  | "login"
  | "admin"
  | "terminal"
  | "safari"
  | "quicktime"
  | "music"
  | "preview"
  | "arcade"
  | "maps"
  | "earth"
  | "skull"
  | "assistant"
  | "notes"
  | "snake"
  | "chess"
  | "tetris"
  | "book"
  | "trash"
  | "voice"
  | "calculator"
  | "binary"
  | "calendar";

export type AppProps = { windowId: string; route: string[] };

export type AppDefinition = {
  id: AppId;
  title: string;
  /** Chemin de l'icône dans client/public/icons. */
  icon: string;
  /** Titre de la fenêtre s'il diffère du nom de l'app (document ouvert, comme dans Aperçu). */
  windowTitle?: string;
  /** Nom affiché en gras dans la barre de menus quand l'app est au premier plan. */
  menuTitle?: string;
  /** Chargé à la demande (React.lazy ou lib/preloadable) : à rendre sous <Suspense>. */
  component: ComponentType<AppProps>;
  /** Télécharge le chunk de l'app sans la rendre (lien profond : en parallèle de l'écran d'accueil). */
  preload?: () => Promise<unknown>;
  /** Ressource API lue au montage de l'app, préchargée sur un lien profond (même URL que son useFetch). */
  prefetch?: string;
  defaultSize: { w: number; h: number };
  minSize: { w: number; h: number };
  /** Masqué du Dock et de la grille mobile tant que non connecté. */
  requiresAuth?: boolean;
  showInDock: boolean;
  /**
   * Largeur (px) de la barre latérale translucide qui monte jusque sous les feux tricolores (Finder,
   * Réglages Système…). L'app doit alors poser sa propre barre latérale transparente de cette largeur
   * et un fond opaque (`bg-mac-window`) sur la zone principale.
   */
  sidebar?: number;
  /** Largeur de fenêtre (px) sous laquelle l'app masque sa barre latérale (défaut 600, cf. @container). */
  sidebarBreakpoint?: number;
  /**
   * Barre d'outils unifiée (Safari) : une seule rangée de 52 px avec les feux tricolores ; l'app y rend sa barre
   * via `useToolbarSlot()` (portail), le titre reste lu par les lecteurs d'écran.
   */
  toolbar?: "unified";
  /** Segment d'URL (hash) : #/<hashSlug>/<route…>. */
  hashSlug: string;
  /** v1.10 (§6 duodecies) : contenu jamais enregistré par le replay (`data-rr-block`) — admin, contact, chat, connexion. */
  replayBlocked?: boolean;
};

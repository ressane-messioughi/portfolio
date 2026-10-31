import { useEffect, useMemo } from "react";
import { create } from "zustand";
import { SETTINGS_PATH } from "@/api/settings";
import { ACCENT_COLORS } from "@/api/types";
import type {
  AccentColor,
  BootSettings,
  ThemeSettings,
  SavedTheme,
  ImageVariants,
  LinkedinProfile,
  DesktopItemOverride,
  DesktopShortcut,
  SiteSettings,
} from "@/api/types";
import { DEFAULT_BOOT_LINES } from "@/content/boot";
import { DEFAULT_LINKEDIN } from "@/content/linkedin";
import { profile } from "@/content/profile";
import { useFetch } from "@/hooks/useFetch";
import { assetUrl } from "@/lib/api";

/** Valeurs par défaut du contrat v1.5 (CONTENT.md §1 « Bureau »). */
/** Texte par défaut de la notification d'information (CONTENT §11) ; « En savoir plus » est un lien séparé. */
export const DEFAULT_NOTICE_TEXT =
  "Ce portfolio enregistre votre parcours (pages, applications, commandes du Terminal, sites ouverts dans Safari, rejeu de session de l'écran) pour l'améliorer. Les mots de passe, le formulaire de contact et la messagerie ne sont jamais enregistrés.";

/** Thème par défaut (API v1.11 §6 quattuordecies). */
export const DEFAULT_THEME: ThemeSettings = {
  highlightColor: "accent",
  materialOpacity: 0.72,
  materialBlurPx: 30,
  windowRadius: 10,
  shadows: "standard",
  fontScale: 1,
  increaseContrast: false,
  reduceTransparency: false,
  reduceMotion: false,
  dock: { size: 48, magnification: true, magnifiedSize: 80, position: "bottom" },
  menuBar: "translucent",
  trafficLights: "color",
  largeCursor: false,
};

const num = (v: unknown, min: number, max: number, fallback: number) =>
  typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;
const bool = (v: unknown, fallback: boolean) => (typeof v === "boolean" ? v : fallback);
const oneOf = <T extends string>(v: unknown, values: readonly T[], fallback: T): T =>
  values.includes(v as T) ? (v as T) : fallback;

/** `theme` complété et borné (champ invalide → défaut) : aucune valeur hors contrat n'atteint le CSS. */
export function normalizeTheme(raw: unknown): ThemeSettings {
  const d = DEFAULT_THEME;
  const v = typeof raw === "object" && raw !== null ? (raw as Record<string, unknown>) : {};
  const dock = typeof v.dock === "object" && v.dock !== null ? (v.dock as Record<string, unknown>) : {};
  return {
    highlightColor: ACCENT_COLORS.includes(v.highlightColor as AccentColor)
      ? (v.highlightColor as AccentColor)
      : "accent",
    materialOpacity: num(v.materialOpacity, 0.4, 1, d.materialOpacity),
    materialBlurPx: num(v.materialBlurPx, 0, 60, d.materialBlurPx),
    windowRadius: num(v.windowRadius, 0, 20, d.windowRadius),
    shadows: oneOf(v.shadows, ["none", "subtle", "standard", "strong"] as const, d.shadows),
    fontScale: num(v.fontScale, 0.85, 1.3, d.fontScale),
    increaseContrast: bool(v.increaseContrast, false),
    reduceTransparency: bool(v.reduceTransparency, false),
    reduceMotion: bool(v.reduceMotion, false),
    dock: {
      size: num(dock.size, 32, 96, d.dock.size),
      magnification: bool(dock.magnification, d.dock.magnification),
      magnifiedSize: num(dock.magnifiedSize, 48, 128, d.dock.magnifiedSize),
      position: oneOf(dock.position, ["bottom", "left", "right"] as const, "bottom"),
    },
    menuBar: oneOf(v.menuBar, ["translucent", "opaque"] as const, "translucent"),
    trafficLights: oneOf(v.trafficLights, ["color", "graphite"] as const, "color"),
    largeCursor: bool(v.largeCursor, false),
  };
}

function normalizeSavedThemes(raw: unknown): SavedTheme[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((item: unknown) => {
    if (typeof item !== "object" || item === null) return [];
    const { name, values } = item as Record<string, unknown>;
    return typeof name === "string" && name.length > 0 ? [{ name, values: normalizeTheme(values) }] : [];
  });
}

export const DEFAULT_SETTINGS: SiteSettings = {
  wallpaperMode: "scene",
  wallpaperScene: "city-night",
  wallpaperImageUrl: null,
  wallpaperVideoUrl: null,
  wallpaperVideoPosterUrl: null,
  avatarUrl: null,
  cvUrl: "/assets/CV-MESSIOUGHI-RESSANE.pdf",
  photoWidget: { enabled: true, imageUrl: null, size: "medium", gallery: [], autoplay: true },
  headline: {
    enabled: true,
    backdrop: "glass",
    title: "Ressane Messioughi",
    subtitle: "Développeur Web Junior · React · Node.js · Express",
  },
  widgets: {
    calendar: true,
    skills: {
      enabled: true,
      ios: true,
      title: "Compétences",
      size: "small",
      items: [],
      showLabels: true,
      background: "glass",
    },
    custom: [],
  },
  desktop: { items: [], shortcuts: [] },
  boot: {
    enabled: true,
    welcomeText: "Bienvenue",
    showAvatar: true,
    speed: 1,
    hiddenChance: 10,
    lines: DEFAULT_BOOT_LINES,
  },
  linkedin: DEFAULT_LINKEDIN,
  accentColor: "orange",
  cvButton: { enabled: true, label: "Télécharger le CV (PDF)", desktopPlacement: "headline", ios: true },
  visitorWidget: { enabled: true, ios: true, showToday: true },
  wallpaperSlideshow: { enabled: false, default: false, images: [], intervalSec: 15 },
  analytics: {
    enabled: true,
    retentionMonths: 13,
    historyRetentionDays: 90,
    replayEnabled: true,
    replayRetentionDays: 30,
    replayQuotaMb: 1024,
  },
  privacy: {
    noticeText: DEFAULT_NOTICE_TEXT,
    noticeVersion: 1,
    controllerName: "Ressane Messioughi",
    contactEmail: null,
  },
  theme: DEFAULT_THEME,
  savedThemes: [],
  recommendations: { enabled: true, notifyEmail: true, rejectedRetentionDays: 30, eraseEmailOnApproval: false },
  statusBar: {
    availability: {
      enabled: true,
      status: "available",
      label: "Disponible",
      details: "",
      nextSlots: [],
      returnDate: null,
    },
    battery: { enabled: true, level: 100, charging: false, text: "" },
    wifi: { enabled: true, title: "Réseau de Ressane" },
  },
  voice: { enabled: true, maxDurationSec: 120, notifyEmail: true, retentionDays: 90 },
  updatedAt: new Date(0).toISOString(),
};

/** Valeur inconnue (serveur antérieur, preset retiré) → orange (API v1.10). */
export const toAccent = (value: unknown): AccentColor =>
  ACCENT_COLORS.includes(value as AccentColor) ? (value as AccentColor) : "orange";

/** Pose l'accent sur <html data-accent> : jetons CSS --accent* (styles/index.css), sans rechargement. */
export function applyAccent(accent: AccentColor): void {
  if (typeof document !== "undefined") document.documentElement.dataset.accent = accent;
}

/**
 * Pose le thème avancé (v1.11) sur <html> : variables CSS bornées (matériaux, rayon, taille du texte) et attributs
 * `data-*` lus par styles/index.css. Aucune chaîne libre : toutes les valeurs viennent de normalizeTheme.
 */
export function applyTheme(theme: ThemeSettings): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.style.setProperty("--mat-k", (theme.materialOpacity / DEFAULT_THEME.materialOpacity).toFixed(3));
  root.style.setProperty("--mat-blur-k", (theme.materialBlurPx / DEFAULT_THEME.materialBlurPx).toFixed(3));
  root.style.setProperty("--radius-window", `${theme.windowRadius}px`);
  root.style.setProperty("--font-scale", theme.fontScale.toFixed(3));
  const data = root.dataset;
  data.shadows = theme.shadows;
  data.menubar = theme.menuBar;
  data.traffic = theme.trafficLights;
  data.highlight = theme.highlightColor;
  data.dockPosition = theme.dock.position;
  const flag = (name: string, on: boolean) => (on ? root.setAttribute(name, "") : root.removeAttribute(name));
  flag("data-increase-contrast", theme.increaseContrast);
  flag("data-reduce-transparency", theme.reduceTransparency);
  flag("data-reduce-motion", theme.reduceMotion);
  flag("data-large-cursor", theme.largeCursor);
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;

/**
 * Tolère les réponses v1.3 (wallpaperMode "three", objets v1.5 absents) et v1.5 : complète avec les défauts,
 * pour que le bureau ne casse jamais pendant un déploiement décalé client / serveur.
 */
export function normalizeSettings(raw: unknown): SiteSettings {
  const value = isObject(raw) ? raw : {};
  const pick = <K extends keyof SiteSettings>(key: K, check: (v: unknown) => boolean): SiteSettings[K] =>
    check(value[key]) ? (value[key] as SiteSettings[K]) : DEFAULT_SETTINGS[key];
  const nested = <T extends object>(
    key:
      | "photoWidget"
      | "headline"
      | "widgets"
      | "cvButton"
      | "visitorWidget"
      | "wallpaperSlideshow"
      | "analytics"
      | "privacy"
      | "recommendations"
      | "voice",
    fallback: T,
  ): T => ({ ...fallback, ...(isObject(value[key]) ? (value[key] as Partial<T>) : {}) }) as T;
  const urlOrNull = (v: unknown) => v === null || typeof v === "string";
  return {
    wallpaperMode: value.wallpaperMode === "image" || value.wallpaperMode === "video" ? value.wallpaperMode : "scene",
    wallpaperScene: pick("wallpaperScene", (v) => typeof v === "string" && v.length > 0),
    wallpaperImageUrl: pick("wallpaperImageUrl", urlOrNull),
    wallpaperVideoUrl: pick("wallpaperVideoUrl", urlOrNull),
    wallpaperVideoPosterUrl: pick("wallpaperVideoPosterUrl", urlOrNull),
    avatarUrl: pick("avatarUrl", urlOrNull),
    cvUrl: pick("cvUrl", (v) => typeof v === "string" && v.length > 0),
    photoWidget: nested("photoWidget", DEFAULT_SETTINGS.photoWidget),
    headline: nested("headline", DEFAULT_SETTINGS.headline),
    widgets: nested("widgets", DEFAULT_SETTINGS.widgets),
    desktop: {
      items:
        isObject(value.desktop) && Array.isArray(value.desktop.items)
          ? (value.desktop.items as DesktopItemOverride[])
          : [],
      shortcuts:
        isObject(value.desktop) && Array.isArray(value.desktop.shortcuts)
          ? (value.desktop.shortcuts as DesktopShortcut[])
          : [],
    },
    boot: normalizeBoot(value.boot),
    linkedin: normalizeLinkedin(value.linkedin),
    accentColor: toAccent(value.accentColor),
    cvButton: nested("cvButton", DEFAULT_SETTINGS.cvButton),
    visitorWidget: nested("visitorWidget", DEFAULT_SETTINGS.visitorWidget),
    wallpaperSlideshow: nested("wallpaperSlideshow", DEFAULT_SETTINGS.wallpaperSlideshow),
    analytics: nested("analytics", DEFAULT_SETTINGS.analytics),
    privacy: nested("privacy", DEFAULT_SETTINGS.privacy),
    theme: normalizeTheme(value.theme),
    savedThemes: normalizeSavedThemes(value.savedThemes),
    skull: isObject(value.skull) ? (value.skull as SiteSettings["skull"]) : undefined,
    assistant: isObject(value.assistant) ? (value.assistant as SiteSettings["assistant"]) : undefined,
    recommendations: nested("recommendations", DEFAULT_SETTINGS.recommendations),
    statusBar: normalizeStatusBar(value.statusBar),
    voice: nested("voice", DEFAULT_SETTINGS.voice),
    imageVariants: isObject(value.imageVariants) ? (value.imageVariants as SiteSettings["imageVariants"]) : {},
    updatedAt: pick("updatedAt", (v) => typeof v === "string"),
  };
}

/** Réglage `statusBar` (v1.12) : fusion par sous-objet, absent (serveur antérieur) → défauts. */
function normalizeStatusBar(raw: unknown): SiteSettings["statusBar"] {
  const fallback = DEFAULT_SETTINGS.statusBar;
  if (!isObject(raw)) return fallback;
  const part = <K extends keyof SiteSettings["statusBar"]>(key: K): SiteSettings["statusBar"][K] => ({
    ...fallback[key],
    ...(isObject(raw[key]) ? (raw[key] as Partial<SiteSettings["statusBar"][K]>) : {}),
  });
  return { availability: part("availability"), battery: part("battery"), wifi: part("wifi") };
}

/** Réglage `linkedin` (v1.9) : absent (serveur antérieur) → profil par défaut ; champ invalide → valeur par défaut. */
function normalizeLinkedin(raw: unknown): LinkedinProfile {
  const fallback = DEFAULT_LINKEDIN;
  if (!isObject(raw)) return fallback;
  const str = (v: unknown, def: string) => (typeof v === "string" ? v : def);
  const strOrNull = (v: unknown, def: string | null) => (v === null || typeof v === "string" ? v : def);
  const list = <T>(v: unknown, def: T[]): T[] => (Array.isArray(v) ? (v as T[]) : def);
  return {
    vanity: typeof raw.vanity === "string" && /^[a-z0-9-]{3,100}$/.test(raw.vanity) ? raw.vanity : fallback.vanity,
    name: str(raw.name, fallback.name) || fallback.name,
    headline: str(raw.headline, fallback.headline),
    location: strOrNull(raw.location, fallback.location),
    connections: strOrNull(raw.connections, fallback.connections),
    about: str(raw.about, fallback.about),
    bannerUrl: strOrNull(raw.bannerUrl, fallback.bannerUrl),
    photoUrl: strOrNull(raw.photoUrl, fallback.photoUrl),
    experiences: list(raw.experiences, fallback.experiences),
    education: list(raw.education, fallback.education),
    skills: list(raw.skills, fallback.skills),
    recommendations: list(raw.recommendations, fallback.recommendations),
    showBadge: typeof raw.showBadge === "boolean" ? raw.showBadge : fallback.showBadge,
  };
}

/** Réglage `boot` (v1.8) : absent (serveur antérieur) → défauts ; lignes conservées telles quelles (non trimées). */
function normalizeBoot(raw: unknown): BootSettings {
  const fallback = DEFAULT_SETTINGS.boot;
  if (!isObject(raw)) return fallback;
  const num = (v: unknown, min: number, max: number, def: number) =>
    typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : def;
  return {
    enabled: typeof raw.enabled === "boolean" ? raw.enabled : fallback.enabled,
    welcomeText: typeof raw.welcomeText === "string" && raw.welcomeText ? raw.welcomeText : fallback.welcomeText,
    showAvatar: typeof raw.showAvatar === "boolean" ? raw.showAvatar : fallback.showAvatar,
    speed: num(raw.speed, 0.25, 4, fallback.speed),
    hiddenChance: Math.round(num(raw.hiddenChance, 2, 100, fallback.hiddenChance)),
    lines: Array.isArray(raw.lines) ? (raw.lines as BootSettings["lines"]) : fallback.lines,
  };
}

type SettingsState = {
  settings: SiteSettings;
  /** "loading" tant que GET /api/settings n'a pas répondu ; "ready" ensuite (erreur = valeurs par défaut). */
  status: "loading" | "ready";
  /**
   * Réglages connus : réponse de l'API, ou dernière réponse mémorisée (localStorage) en attendant la nouvelle.
   * Tant qu'ils sont inconnus, l'état est « inconnu », pas « défaut » : ni fond ni photo par défaut affichés.
   */
  known: boolean;
  /** Accepte une réponse brute de l'API (normalisée). */
  setSettings: (settings: unknown) => void;
  markReady: () => void;
};

const CACHE_KEY = "settings_cache";

function readCache(): SiteSettings | null {
  try {
    const raw = window.localStorage.getItem(CACHE_KEY);
    return raw ? normalizeSettings(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

function writeCache(raw: unknown): void {
  try {
    window.localStorage.setItem(CACHE_KEY, JSON.stringify(raw));
  } catch {
    // Quota ou navigation privée : le prochain chargement attendra simplement l'API.
  }
}

const cached = typeof window === "undefined" ? null : readCache();
applyAccent(cached?.accentColor ?? "orange");
applyTheme(cached?.theme ?? DEFAULT_THEME);

export const useSettingsStore = create<SettingsState>()((set) => ({
  settings: cached ?? DEFAULT_SETTINGS,
  status: "loading",
  known: cached !== null,
  setSettings: (settings) => {
    writeCache(settings);
    const normalized = normalizeSettings(settings);
    applyAccent(normalized.accentColor);
    applyTheme(normalized.theme);
    set({ settings: normalized, status: "ready", known: true });
  },
  markReady: () => set({ status: "ready", known: true }),
}));

/** À monter une seule fois (App) : charge les réglages publics au démarrage. */
export function useSettingsLoader(): void {
  const { data, error } = useFetch<unknown>(SETTINGS_PATH);
  const setSettings = useSettingsStore((s) => s.setSettings);
  const markReady = useSettingsStore((s) => s.markReady);
  useEffect(() => {
    if (data) setSettings(data);
    else if (error) markReady();
  }, [data, error, setSettings, markReady]);
}

/**
 * Vrai dès que les réglages sont connus (mémorisés ou reçus). Les images qui en dépendent attendent ce signal :
 * aucun portrait ni fond par défaut n'est affiché (ni téléchargé) avant le bon.
 */
export const useSettingsReady = (): boolean => useSettingsStore((s) => s.known);

/** URL de la photo de profil courante (réglage admin, sinon avatar par défaut). */
export function useAvatarSrc(): string {
  const avatarUrl = useSettingsStore((s) => s.settings.avatarUrl);
  return avatarUrl ? assetUrl(avatarUrl) : profile.avatar;
}

/** Vrai si une photo personnalisée est définie. */
export const useHasCustomAvatar = (): boolean => useSettingsStore((s) => s.settings.avatarUrl !== null);

/** Variantes WebP (v1.8.1) d'une URL d'image des réglages. */
export function useSettingsImageVariants(url: string | null | undefined): ImageVariants | undefined {
  return useSettingsStore((s) => (url ? s.settings.imageVariants?.[url] : undefined));
}

/** Variantes de l'image du widget photo (même repli que `usePhotoWidgetSrc`). */
export function usePhotoWidgetVariants(): ImageVariants | undefined {
  const imageUrl = useSettingsStore((s) => s.settings.photoWidget.imageUrl);
  const avatarUrl = useSettingsStore((s) => s.settings.avatarUrl);
  return useSettingsImageVariants(imageUrl ?? avatarUrl);
}

/** v1.13 : toutes les photos du widget (la principale puis la galerie), URL résolues + variantes. */
export type PhotoSlide = { src: string; variants: ImageVariants | undefined };
export function usePhotoWidgetSlides(): PhotoSlide[] {
  const imageUrl = useSettingsStore((s) => s.settings.photoWidget.imageUrl);
  const gallery = useSettingsStore((s) => s.settings.photoWidget.gallery);
  const avatarUrl = useSettingsStore((s) => s.settings.avatarUrl);
  const variants = useSettingsStore((s) => s.settings.imageVariants);
  return useMemo(() => {
    const first = imageUrl ?? avatarUrl;
    return [
      { src: first ? assetUrl(first) : "/assets/avatar-hd.webp", variants: first ? variants?.[first] : undefined },
      ...(Array.isArray(gallery) ? gallery : []).map((ref) => ({ src: assetUrl(ref), variants: variants?.[ref] })),
    ];
  }, [imageUrl, gallery, avatarUrl, variants]);
}

/** Image du widget photo : `photoWidget.imageUrl`, sinon photo de profil, sinon portrait par défaut. */
export function usePhotoWidgetSrc(): string {
  const imageUrl = useSettingsStore((s) => s.settings.photoWidget.imageUrl);
  const avatarUrl = useSettingsStore((s) => s.settings.avatarUrl);
  const url = imageUrl ?? avatarUrl;
  return url ? assetUrl(url) : "/assets/avatar-hd.webp";
}

/** PDF du CV (`settings.cvUrl`, remplaçable dans l'admin), résolu en URL utilisable. */
export function useCvUrl(): string {
  const cvUrl = useSettingsStore((s) => s.settings.cvUrl);
  return assetUrl(cvUrl);
}

/** Thème avancé courant (v1.11). */
export function useThemeSettings(): ThemeSettings {
  return useSettingsStore((s) => s.settings.theme);
}

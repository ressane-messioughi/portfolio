// Types recopiés de docs/API.md (contrat v1.2). Ne pas les inventer : toute évolution passe par l'architecte.

import type { Block } from "./blocks";

export type ErrorCode =
  | "VALIDATION_ERROR"
  | "INVALID_JSON"
  | "UNAUTHORIZED"
  | "INVALID_CREDENTIALS"
  | "NOT_FOUND"
  | "SLUG_TAKEN"
  | "PAYLOAD_TOO_LARGE"
  | "UNSUPPORTED_MEDIA_TYPE"
  | "RATE_LIMITED"
  | "CONVERSATION_CLOSED"
  | "COMMAND_TAKEN"
  | "TRIGGER_TAKEN"
  | "REPLAY_LIMIT_REACHED"
  | "UPSTREAM_UNAVAILABLE"
  | "NAME_TAKEN"
  | "SLOT_TAKEN"
  | "FORBIDDEN_ORIGIN"
  | "INTERNAL_ERROR";

export type ValidationDetail = { path: string; message: string };

export type ApiErrorBody = {
  error: { code: ErrorCode; message: string; details?: ValidationDetail[] };
};

// ─── Images responsives (API v1.8.1) ─────────────────────────────────
export type ImageVariants = { w480: string; w960: string; w1600: string };
export type ImageVariantsMap = Record<string, ImageVariants>;

export type Paginated<T> = {
  items: T[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
};

export type ItemsResponse<T> = { items: T[] };

// ─── Santé ───────────────────────────────────────────────────────────
export type Health = {
  status: "ok" | "error";
  version: string;
  uptime: number;
  timestamp: string;
  db: "ok" | "error";
  mail: "enabled" | "disabled";
};

// ─── Auth ────────────────────────────────────────────────────────────
export type LoginInput = { email: string; password: string };
export type LoginResponse = { token: string; expiresAt: string };
export type MeResponse = { authenticated: true; email: string; role: "admin"; expiresAt: string };

// ─── Projets ─────────────────────────────────────────────────────────
export type Project = {
  /** v1.8.1 — variantes WebP par URL d'image `/uploads` (absente → URL d'origine). */
  imageVariants?: ImageVariantsMap;
  id: number;
  slug: string;
  title: string;
  year: number | null;
  tagline: string;
  description: string;
  /** v1.13 : page riche en blocs (même éditeur que le Blog) ; null = description seule. */
  blocks: Block[] | null;
  highlights: string[];
  stack: string[];
  coverImage: string | null;
  gallery: string[];
  demoUrl: string | null;
  repoUrl: string | null;
  featured: boolean;
  published: boolean;
  order: number;
  createdAt: string;
  updatedAt: string;
};

/** Corps de POST et PUT (PUT = remplacement complet). */
export type ProjectInput = {
  title: string;
  slug?: string;
  year: number | null;
  tagline: string;
  description: string;
  blocks: Block[] | null;
  highlights: string[];
  stack: string[];
  coverImage: string | null;
  gallery: string[];
  demoUrl: string | null;
  repoUrl: string | null;
  featured: boolean;
  published: boolean;
};

// ─── Upload ──────────────────────────────────────────────────────────
export type UploadResult = { url: string; filename: string; size: number; mimeType: string };

// ─── Blog ────────────────────────────────────────────────────────────
export type PostStatus = "draft" | "published";

export type PostSummary = {
  /** v1.8.1 — variantes WebP par URL d'image `/uploads` (absente → URL d'origine). */
  imageVariants?: ImageVariantsMap;
  id: number;
  slug: string;
  title: string;
  excerpt: string;
  coverImage: string | null;
  tags: string[];
  status: PostStatus;
  publishedAt: string | null;
  readingTime: number;
  createdAt: string;
  updatedAt: string;
};

export type Post = PostSummary & {
  content: string;
  /** v1.12 — article en blocs (`blocks`) ou en Markdown (`content`, défaut). */
  format?: "markdown" | "blocks";
  blocks?: import("./blocks").Block[] | null;
};

export type PostInput = {
  title: string;
  slug?: string;
  excerpt?: string | null;
  content: string;
  coverImage?: string | null;
  tags?: string[];
  status?: PostStatus;
  publishedAt?: string | null;
  format?: "markdown" | "blocks";
  blocks?: import("./blocks").Block[] | null;
};

export type TagCount = { tag: string; count: number };

// ─── Contact ─────────────────────────────────────────────────────────
export type ContactMessage = {
  id: number;
  name: string | null;
  email: string;
  subject: string;
  message: string;
  delivered: boolean;
  read: boolean;
  createdAt: string;
};

export type ContactInput = {
  subject: string;
  email: string;
  message: string;
  name?: string | null;
  website?: string;
};

export type ContactResponse = { ok: true; delivered: boolean };

// ─── Prospection ─────────────────────────────────────────────────────
export const PROSPECT_STATUSES = ["new", "contacted", "meeting", "proposal", "won", "lost"] as const;
export type ProspectStatus = (typeof PROSPECT_STATUSES)[number];

export const PROSPECT_SOURCES = [
  "linkedin",
  "email",
  "phone",
  "referral",
  "website",
  "contact_form",
  "event",
  "other",
] as const;
export type ProspectSource = (typeof PROSPECT_SOURCES)[number];

export type Prospect = {
  id: number;
  name: string;
  company: string | null;
  email: string | null;
  phone: string | null;
  website: string | null;
  source: ProspectSource;
  status: ProspectStatus;
  estimatedValue: number | null;
  notes: string;
  nextFollowUp: string | null;
  lastContactedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type ProspectInput = {
  name: string;
  company?: string | null;
  email?: string | null;
  phone?: string | null;
  website?: string | null;
  source?: ProspectSource;
  status?: ProspectStatus;
  estimatedValue?: number | null;
  notes?: string;
  nextFollowUp?: string | null;
  lastContactedAt?: string | null;
};

export type ProspectSort = "nextFollowUp" | "updatedAt" | "createdAt" | "name" | "estimatedValue";

export type ProspectStats = {
  total: number;
  byStatus: Record<ProspectStatus, number>;
  due: number;
  overdue: number;
  pipelineValue: number;
};

// ─── Apparence (API v1.5 §6 bis) ─────────────────────────────────────
/** "three" = alias v1.3 de "scene" (toléré à la lecture et en PATCH). */
export type WallpaperMode = "scene" | "image" | "video";
export type HeadlineBackdrop = "none" | "glass";
export type PhotoWidgetSize = "small" | "medium" | "large";
export type PhotoWidgetSettings = {
  enabled: boolean;
  imageUrl: string | null;
  size: PhotoWidgetSize;
  /** v1.13 : photos supplémentaires (défilement gauche/droite). */
  gallery: string[];
  autoplay: boolean;
};
export type HeadlineSettings = { enabled: boolean; backdrop: HeadlineBackdrop; title: string; subtitle: string | null };
// v1.13 — widget Compétences et widgets personnalisés
export type WidgetSize = "small" | "wide" | "large";
export type WidgetBackground = "glass" | "dark" | "light" | "accent" | "color" | "image";
export type CustomWidgetKind = "note" | "link" | "image" | "countdown" | "clock" | "skills" | "quote";
export type SkillsWidgetSettings = {
  enabled: boolean;
  ios: boolean;
  title: string;
  size: WidgetSize;
  /** Vide = toutes les compétences du CV. */
  items: string[];
  showLabels: boolean;
  background: WidgetBackground;
};
export type CustomWidget = {
  id: string;
  kind: CustomWidgetKind;
  enabled: boolean;
  ios: boolean;
  title: string;
  text: string;
  url: string | null;
  imageUrl: string | null;
  date: string | null;
  timezone: string | null;
  items: string[];
  size: WidgetSize;
  background: WidgetBackground;
  color: string | null;
};
export type DesktopWidgetsSettings = { calendar: boolean; skills: SkillsWidgetSettings; custom: CustomWidget[] };
// v1.7 — bureau configurable (API §6 bis)
export type DesktopItemOverride = {
  id: string;
  x: number | null;
  y: number | null;
  hidden: boolean;
  label: string | null;
  iconUrl: string | null;
};
export type DesktopShortcutAction =
  | { type: "open-app"; appId: string }
  | { type: "open-url"; url: string; inSafari: boolean }
  | { type: "open-file"; url: string };
export type DesktopShortcut = { id: string; label: string; iconUrl: string | null; action: DesktopShortcutAction };
export type DesktopSettings = { items: DesktopItemOverride[]; shortcuts: DesktopShortcut[] };
// v1.8 — démarrage façon MS-DOS (API §6 bis)
export const BOOT_COLORS = ["default", "gray", "white", "green", "yellow", "red", "cyan", "blue", "magenta"] as const;
export type BootColor = (typeof BOOT_COLORS)[number];
export type BootLine = { text: string; color: BootColor; delayMs: number; hidden: boolean };
// ─── Page LinkedIn de Safari (API v1.9 §6 bis) ──────────────────────
export type LinkedinExperience = {
  title: string;
  company: string;
  location: string | null;
  start: string;
  end: string | null;
  description: string;
};
export type LinkedinEducation = {
  school: string;
  degree: string;
  start: string | null;
  end: string | null;
  description: string;
};
export type LinkedinRecommendation = { author: string; role: string; text: string };
export type LinkedinProfile = {
  vanity: string;
  name: string;
  headline: string;
  location: string | null;
  connections: string | null;
  about: string;
  bannerUrl: string | null;
  photoUrl: string | null;
  experiences: LinkedinExperience[];
  education: LinkedinEducation[];
  skills: string[];
  recommendations: LinkedinRecommendation[];
  showBadge: boolean;
};

// ─── v1.10 (API §6 bis) ─────────────────────────────────────────────
export const ACCENT_COLORS = ["orange", "blue", "purple", "pink", "red", "yellow", "green", "graphite"] as const;
export type AccentColor = (typeof ACCENT_COLORS)[number];
export type CvButtonSettings = {
  enabled: boolean;
  label: string;
  desktopPlacement: "headline" | "widget";
  ios: boolean;
};
export type VisitorWidgetSettings = { enabled: boolean; ios: boolean; showToday: boolean };
/** v1.13 : diaporama de fond d'écran (`enabled` = proposé dans le Centre de contrôle, `default` = mode par défaut). */
export type WallpaperSlideshowSettings = { enabled: boolean; default: boolean; images: string[]; intervalSec: number };
export type AnalyticsSettings = {
  enabled: boolean;
  retentionMonths: number;
  historyRetentionDays: number;
  replayEnabled: boolean;
  replayRetentionDays: number;
  replayQuotaMb: number;
};
export type PrivacySettings = {
  noticeText: string;
  noticeVersion: number;
  controllerName: string;
  contactEmail: string | null;
};

export type BootSettings = {
  enabled: boolean;
  welcomeText: string;
  showAvatar: boolean;
  speed: number;
  hiddenChance: number;
  lines: BootLine[];
};
export type DesktopItemPatch = Partial<Omit<DesktopItemOverride, "id">> & { id: string; reset?: boolean };
// ─── Réglages v1.11 (API §6 quattuordecies) ─────────────────────────
export type ThemeShadows = "none" | "subtle" | "standard" | "strong";
export type DockPosition = "bottom" | "left" | "right";
export type ThemeSettings = {
  highlightColor: AccentColor | "accent";
  materialOpacity: number;
  materialBlurPx: number;
  windowRadius: number;
  shadows: ThemeShadows;
  fontScale: number;
  increaseContrast: boolean;
  reduceTransparency: boolean;
  reduceMotion: boolean;
  dock: { size: number; magnification: boolean; magnifiedSize: number; position: DockPosition };
  menuBar: "translucent" | "opaque";
  trafficLights: "color" | "graphite";
  largeCursor: boolean;
};
export type SavedTheme = { name: string; values: ThemeSettings };
export type SkullZoneSettings = {
  id: "shoulder" | "arm" | "elbow" | "forearm" | "wrist" | "carpals" | "metacarpals" | "fingers";
  label: string;
  text: string;
  bones: number | null;
  muscles: number | null;
  fibonacci: string;
};
export type SkullSettingsV111 = { title: string; intro: string; disclaimer: string; zones: SkullZoneSettings[] };
export type AssistantSettingsV111 = {
  name: string;
  command: string;
  welcome: string;
  defaultAnswer: string;
  typingSpeed: number;
};
export type RecommendationsSettings = {
  enabled: boolean;
  notifyEmail: boolean;
  rejectedRetentionDays: number;
  eraseEmailOnApproval: boolean;
};

// ─── v1.12 (§6 quindecies) : barre de menus, messages vocaux ──────────
export type AvailabilityStatus = "available" | "busy" | "away" | "unavailable";
export type StatusBarSettings = {
  availability: {
    enabled: boolean;
    status: AvailabilityStatus;
    label: string;
    details: string;
    nextSlots: string[];
    returnDate: string | null;
  };
  battery: { enabled: boolean; level: number; charging: boolean; text: string };
  wifi: { enabled: boolean; title: string };
};
export type VoiceSettings = { enabled: boolean; maxDurationSec: number; notifyEmail: boolean; retentionDays: number };

export type SiteSettings = {
  /** v1.8.1 — variantes WebP par URL d'image `/uploads` (absente → URL d'origine). */
  imageVariants?: ImageVariantsMap;
  wallpaperMode: WallpaperMode;
  wallpaperScene: string;
  wallpaperImageUrl: string | null;
  wallpaperVideoUrl: string | null;
  wallpaperVideoPosterUrl: string | null;
  avatarUrl: string | null;
  cvUrl: string;
  photoWidget: PhotoWidgetSettings;
  headline: HeadlineSettings;
  widgets: DesktopWidgetsSettings;
  desktop: DesktopSettings;
  boot: BootSettings;
  linkedin: LinkedinProfile;
  accentColor: AccentColor;
  cvButton: CvButtonSettings;
  visitorWidget: VisitorWidgetSettings;
  wallpaperSlideshow: WallpaperSlideshowSettings;
  analytics: AnalyticsSettings;
  privacy: PrivacySettings;
  /** v1.11 — absents d'un serveur antérieur : complétés par les défauts (normalizeSettings). */
  theme: ThemeSettings;
  savedThemes: SavedTheme[];
  skull?: SkullSettingsV111;
  assistant?: AssistantSettingsV111;
  recommendations: RecommendationsSettings;
  statusBar: StatusBarSettings;
  voice: VoiceSettings;
  updatedAt: string;
};
export type SiteSettingsPatch = Partial<{
  /** "three" reste accepté (alias v1.3) : compatible avec un serveur v1.3 comme v1.5. */
  wallpaperMode: WallpaperMode | "three";
  wallpaperScene: string;
  wallpaperImageUrl: string | null;
  wallpaperVideoUrl: string | null;
  wallpaperVideoPosterUrl: string | null;
  avatarUrl: string | null;
  cvUrl: string;
  photoWidget: Partial<PhotoWidgetSettings>;
  headline: Partial<HeadlineSettings>;
  widgets: Partial<DesktopWidgetsSettings>;
  desktop: Partial<{ items: DesktopItemPatch[]; shortcuts: DesktopShortcut[] }>;
  boot: Partial<BootSettings>;
  linkedin: Partial<LinkedinProfile>;
  accentColor: AccentColor;
  cvButton: Partial<CvButtonSettings>;
  visitorWidget: Partial<VisitorWidgetSettings>;
  wallpaperSlideshow: Partial<WallpaperSlideshowSettings>;
  analytics: Partial<AnalyticsSettings>;
  privacy: Partial<Omit<PrivacySettings, "noticeVersion">>;
  theme: Partial<Omit<ThemeSettings, "dock">> & { dock?: Partial<ThemeSettings["dock"]> };
  savedThemes: SavedTheme[];
  skull: Partial<SkullSettingsV111>;
  assistant: Partial<AssistantSettingsV111>;
  recommendations: Partial<RecommendationsSettings>;
  statusBar: {
    availability?: Partial<StatusBarSettings["availability"]>;
    battery?: Partial<StatusBarSettings["battery"]>;
    wifi?: Partial<StatusBarSettings["wifi"]>;
  };
  voice: Partial<VoiceSettings>;
}>;

// ─── Compte admin (API v1.4 §2) ──────────────────────────────────────
export type PasswordChangeInput = { currentPassword: string; newPassword: string };
export type AccountChangeInput = { email: string; currentPassword: string };
export type SessionResponse = { token: string; expiresAt: string; email: string };

// ─── Chat (API v1.4 §6 ter) ──────────────────────────────────────────
export type ChatSender = "visitor" | "admin";
export type ChatMessage = {
  id: number;
  conversationId: string;
  sender: ChatSender;
  text: string;
  createdAt: string;
};
export type ChatConversationStatus = "open" | "closed";
export type ChatConversationPublic = { id: string; status: ChatConversationStatus; createdAt: string };
export type ChatConversationSummary = {
  id: string;
  name: string | null;
  email: string | null;
  status: ChatConversationStatus;
  createdAt: string;
  lastMessageAt: string;
  lastMessagePreview: string | null;
  lastMessageSender: ChatSender | null;
  unreadCount: number;
  visitorLastSeenAt: string | null;
  visitorOnline: boolean;
};
export type ChatStartInput = { name?: string | null; email?: string | null; message?: string; website?: string };
export type ChatStartResponse = { conversation: ChatConversationPublic; visitorToken: string; messages: ChatMessage[] };
export type ChatMessagesResponse = { status: ChatConversationStatus; messages: ChatMessage[] };
export type ChatInbox = Paginated<ChatConversationSummary> & { unreadTotal: number };
export type ChatThreadResponse = { conversation: ChatConversationSummary; messages: ChatMessage[] };

// ─── Terminal (API v1.6 §6 quater) ───────────────────────────────────
export type TerminalSystemOp = "fullscreen" | "login" | "logout" | "theme-toggle" | "lock";
export const TERMINAL_EFFECTS = ["confetti", "matrix", "shake", "invert", "rainbow", "crt", "party"] as const;
export type TerminalEffect = (typeof TERMINAL_EFFECTS)[number];
export const TERMINAL_MUSIC_OPS = ["play", "pause", "toggle", "next", "prev", "stop"] as const;
export type TerminalMusicOp = (typeof TERMINAL_MUSIC_OPS)[number];
export type TerminalLeafAction =
  | { type: "print"; lines: string[] }
  | { type: "open-app"; appId: string }
  | { type: "open-url"; url: string; inSafari?: boolean }
  // v1.13 : fichier du site (PDF ou image) ouvert dans Aperçu.
  | { type: "open-file"; url: string }
  | { type: "system"; op: TerminalSystemOp }
  | { type: "effect"; effect: TerminalEffect; durationMs?: number }
  | { type: "music"; op: TerminalMusicOp; track?: string }
  // v1.10 — actions partagées avec les easter eggs (client uniquement)
  | { type: "rain"; style: "confetti" | "emoji"; emoji: string[]; durationMs: number }
  | { type: "notify"; title: string; body: string; iconUrl: string | null; durationMs: number }
  | {
      type: "wallpaper";
      mode: "scene" | "image" | "video";
      scene: string | null;
      url: string | null;
      durationMs: number | null;
    }
  | { type: "sound"; url: string; volume: number }
  | { type: "splash"; title: string; text: string; theme: "dark" | "light" | "accent"; durationMs: number | null }
  // v1.11 — révèle un indice Fibonacci (Terminal s'il est ouvert, sinon notification) et le marque trouvé.
  | { type: "hint"; hintId: number };
export type TerminalAction = TerminalLeafAction | { type: "sequence"; steps: TerminalLeafAction[] };
export type TerminalActionType = TerminalAction["type"];
export type TerminalCommand = {
  id: number;
  name: string;
  aliases: string[];
  description: string;
  action: TerminalAction;
  enabled: boolean;
  /** v1.7.2 — absente de help, ls et Tab, exécutable si tapée (easter egg). */
  hidden: boolean;
  /** v1.7.2 — séquence de touches secrète (2..16) ou null. */
  trigger: string[] | null;
  order: number;
  createdAt: string;
  updatedAt: string;
};
export type TerminalCommandInput = {
  name: string;
  aliases: string[];
  description: string;
  action: TerminalAction;
  enabled: boolean;
  hidden: boolean;
  trigger: string[] | null;
};

// ─── GitHub (API v1.7 §6 quinquies) ──────────────────────────────────
export type GithubRepo = {
  name: string;
  fullName: string;
  description: string | null;
  htmlUrl: string;
  homepage: string | null;
  language: string | null;
  stars: number;
  forks: number;
  topics: string[];
  fork: boolean;
  archived: boolean;
  pushedAt: string | null;
  updatedAt: string;
};
export type GithubProfile = {
  user: {
    login: string;
    name: string | null;
    avatarUrl: string;
    bio: string | null;
    htmlUrl: string;
    blog: string | null;
    location: string | null;
    company: string | null;
    followers: number;
    following: number;
    publicRepos: number;
    createdAt: string;
  };
  repos: GithubRepo[];
  fetchedAt: string;
  stale: boolean;
};

// ─── Vidéos (API v1.7 §6 sexies) ─────────────────────────────────────
export type Video = {
  /** v1.8.1 — variantes WebP par URL d'image `/uploads` (absente → URL d'origine). */
  imageVariants?: ImageVariantsMap;
  id: number;
  title: string;
  url: string;
  posterUrl: string | null;
  published: boolean;
  order: number;
  createdAt: string;
  updatedAt: string;
};
export type VideoInput = { title: string; url: string; posterUrl: string | null; published: boolean };

// ─── Musique (API v1.7.1 §6 septies) ─────────────────────────────────
export type Track = {
  /** v1.8.1 — variantes WebP par URL d'image `/uploads` (absente → URL d'origine). */
  imageVariants?: ImageVariantsMap;
  id: number;
  title: string;
  artist: string;
  album: string | null;
  url: string;
  coverUrl: string | null;
  durationSec: number | null;
  published: boolean;
  order: number;
  createdAt: string;
  updatedAt: string;
};
export type TrackInput = {
  title: string;
  artist: string;
  album: string | null;
  url: string;
  coverUrl: string | null;
  durationSec: number | null;
  published: boolean;
};

// ─── Historique du Terminal (API v1.8 §6 octies) ─────────────────────
export type TerminalHistoryEntry = {
  id: number;
  input: string;
  resolved: string | null;
  sessionId: string;
  createdAt: string;
};

// ─── Safari : vérification d'intégrabilité (API v1.9 §6 nonies) ─────
export type BrowserCheckReason =
  | "ok"
  | "x-frame-options"
  | "frame-ancestors"
  | "self"
  | "not-https"
  | "blocked-address"
  | "too-many-redirects"
  | "http-error"
  | "timeout"
  | "unreachable";
export type BrowserCheck = {
  url: string;
  finalUrl: string;
  embeddable: boolean;
  reason: BrowserCheckReason;
  status: number | null;
  title: string | null;
};

// ─── Easter eggs (API v1.10 §6 decies) ───────────────────────────────
export type EggTrigger =
  | { type: "terminal"; command: string; hidden: boolean }
  | { type: "keys"; keys: string[] }
  | { type: "word"; word: string }
  | { type: "clicks"; targetId: string; count: number; windowMs: number }
  | { type: "date"; month: number | null; day: number | null; time: string | null; windowMin: number }
  | { type: "visits"; count: number; mode: "equals" | "every" }
  // v1.11
  | { type: "geo"; lat: number; lng: number; radiusKm: number; minZoom: number; app: "maps" | "earth" | "any" }
  | { type: "fibonacci" }
  // v1.13
  | { type: "calculator"; expression: string };
export type EggTriggerType = EggTrigger["type"];
export type EggStep = { action: TerminalLeafAction; delayMs: number };
export type EasterEgg = {
  id: number;
  name: string;
  description: string;
  enabled: boolean;
  frequency: "once" | "always";
  trigger: EggTrigger;
  steps: EggStep[];
  hitCount: number;
  lastHitAt: string | null;
  createdAt: string;
  updatedAt: string;
};
export type PublicEasterEgg = Pick<EasterEgg, "id" | "description" | "frequency" | "trigger" | "steps">;
export type EasterEggInput = Pick<EasterEgg, "name" | "description" | "enabled" | "frequency" | "trigger" | "steps">;

// ─── Visites (API v1.10 §6 undecies) ─────────────────────────────────
export type VisitLayout = "desktop" | "ipad" | "iphone";
export type VisitBrowser = "chrome" | "safari" | "firefox" | "edge" | "opera" | "samsung" | "other";
export type Visit = {
  id: string;
  day: string;
  createdAt: string;
  visitor: string | null;
  path: string;
  referrerHost: string | null;
  layout: VisitLayout;
  browser: VisitBrowser;
  lang: string | null;
  durationSec: number | null;
  ip: string | null;
  location: {
    city: string | null;
    region: string | null;
    country: string | null;
    latitude: number | null;
    longitude: number | null;
  } | null;
  label: string | null;
};
export type VisitSummary = { total: number; today: number; since: string };
export type VisitStats = {
  from: string;
  to: string;
  granularity: "day" | "week";
  series: { period: string; visitors: number | null; visits: number; avgDurationSec: number | null }[];
  topPages: { path: string; visits: number }[];
  topReferrers: { host: string | null; visits: number }[];
  layouts: Record<VisitLayout, number>;
  browsers: Record<VisitBrowser, number>;
  totals: { visits: number; visitors: number; avgDurationSec: number | null };
};

// ─── Parcours, replay et RGPD (API v1.10 §6 duodecies, §6 terdecies) ─
export type JourneyEvent =
  | { type: "page"; at: string; path: string }
  | { type: "app"; at: string; appId: string; action: "open" | "close" }
  | {
      type: "safari";
      at: string;
      url: string;
      host: string;
      title: string | null;
      embeddable: boolean;
      reason: BrowserCheck["reason"];
    }
  | { type: "command"; at: string; input: string; resolved: string | null };
export type SessionSummary = Pick<
  Visit,
  "id" | "day" | "createdAt" | "path" | "layout" | "browser" | "referrerHost" | "durationSec"
> & {
  counts: { pages: number; apps: number; sites: number; commands: number };
  replay: { sizeBytes: number; durationMs: number; chunks: number } | null;
  ip: string | null;
  label: string | null;
  lang: string | null;
  visitor: string | null;
  location: Visit["location"];
};
export type SessionDetail = { session: SessionSummary; events: JourneyEvent[] };
export type SessionDeleted = { deleted: { visits: number; events: number; commands: number; replayChunks: number } };
export type ReplayPage = {
  sessionId: string;
  startedAt: string;
  durationMs: number;
  sizeBytes: number;
  events: unknown[];
  nextSeq: number | null;
};
export type ProcessingActivity = {
  id: "visits" | "journey" | "terminal-history" | "replay" | "contact" | "chat" | "logs" | "easter-egg-hits";
  purpose: string;
  legalBasis: string;
  dataCategories: string[];
  dataSubjects: string;
  retention: string;
  recipients: string;
  transfersOutsideEU: string;
  security: string[];
};
export type ProcessingRegister = {
  generatedAt: string;
  controller: { name: string; contactEmail: string | null };
  activities: ProcessingActivity[];
};

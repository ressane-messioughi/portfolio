import type { Db } from "../db/connection.js";
import {
  DEFAULT_CV_URL,
  MAX_DESKTOP_ITEMS,
  MAX_DESKTOP_ITEMS_MESSAGE,
  storedAccent,
  storedAnalytics,
  storedBoot,
  storedCvButton,
  storedLinkedin,
  storedVisitorWidget,
  storedWallpaperSlideshow,
  storedPrivacy,
  storedTheme,
  storedSkull,
  storedAssistant,
  storedSavedThemes,
  storedRecommendations,
  storedStatusBar,
  storedVoice,
  type StatusBar,
  type VoiceSettings,
  type SavedTheme,
  type RecommendationSettings,
  type Theme,
  type Skull,
  type AssistantSettings,
  type Privacy,
  type AccentColor,
  type Analytics,
  type CvButton,
  type VisitorWidget,
  type WallpaperSlideshow,
  type Linkedin,
  storedDesktop,
  type Boot,
  type Desktop,
  type DesktopItem,
  type DesktopItemPatch,
  storedHeadline,
  storedPhotoWidget,
  storedScene,
  storedWidgets,
  type Headline,
  type PhotoWidget,
  type UpdateSettingsInput,
  type WallpaperMode,
  type Widgets,
} from "../schemas/settings.js";
import { validationError } from "../utils/HttpError.js";
import { NO_VARIANTS, type ImageVariants, type VariantResolver } from "./imageVariants.js";

/** API v1.6 §6 bis : toujours complet (défauts appliqués), jamais "three". */
export type SiteSettings = {
  wallpaperMode: WallpaperMode;
  wallpaperScene: string;
  wallpaperImageUrl: string | null;
  wallpaperVideoUrl: string | null;
  wallpaperVideoPosterUrl: string | null;
  avatarUrl: string | null;
  cvUrl: string;
  photoWidget: PhotoWidget;
  headline: Headline;
  widgets: Widgets;
  desktop: Desktop;
  boot: Boot;
  linkedin: Linkedin;
  accentColor: AccentColor;
  cvButton: CvButton;
  visitorWidget: VisitorWidget;
  wallpaperSlideshow: WallpaperSlideshow;
  analytics: Analytics;
  privacy: Privacy;
  theme: Theme;
  skull: Skull;
  assistant: AssistantSettings;
  savedThemes: SavedTheme[];
  recommendations: RecommendationSettings;
  statusBar: StatusBar;
  voice: VoiceSettings;
  updatedAt: string;
};

type SettingsRow = {
  wallpaper_mode: string;
  wallpaper_scene: string;
  wallpaper_image_url: string | null;
  wallpaper_video_url: string | null;
  wallpaper_video_poster_url: string | null;
  avatar_url: string | null;
  cv_url: string | null;
  photo_widget: string;
  headline: string;
  widgets: string;
  desktop: string;
  boot: string;
  linkedin: string;
  accent_color: string;
  cv_button: string;
  visitor_widget: string;
  wallpaper_slideshow: string;
  analytics: string;
  privacy: string;
  theme: string;
  skull: string;
  assistant: string;
  saved_themes: string;
  recommendations: string;
  status_bar: string;
  voice: string;
  updated_at: string;
};

function parseJson(value: string): unknown {
  try {
    return JSON.parse(value);
  } catch {
    return {};
  }
}

const toSettings = (row: SettingsRow): SiteSettings => ({
  // Rétrocompatibilité v1.3 : tout ce qui n'est pas "image" (dont "three") est lu "scene".
  wallpaperMode: row.wallpaper_mode === "image" || row.wallpaper_mode === "video" ? row.wallpaper_mode : "scene",
  wallpaperScene: storedScene.parse(row.wallpaper_scene),
  wallpaperImageUrl: row.wallpaper_image_url,
  wallpaperVideoUrl: row.wallpaper_video_url,
  wallpaperVideoPosterUrl: row.wallpaper_video_poster_url,
  avatarUrl: row.avatar_url,
  cvUrl: row.cv_url ?? DEFAULT_CV_URL,
  photoWidget: storedPhotoWidget.parse(parseJson(row.photo_widget)),
  headline: storedHeadline.parse(parseJson(row.headline)),
  widgets: storedWidgets.parse(parseJson(row.widgets)),
  desktop: storedDesktop.parse(parseJson(row.desktop)),
  boot: storedBoot.parse(parseJson(row.boot)),
  linkedin: storedLinkedin.parse(parseJson(row.linkedin)),
  accentColor: storedAccent.parse(row.accent_color),
  cvButton: storedCvButton.parse(parseJson(row.cv_button)),
  visitorWidget: storedVisitorWidget.parse(parseJson(row.visitor_widget)),
  wallpaperSlideshow: storedWallpaperSlideshow.parse(parseJson(row.wallpaper_slideshow)),
  analytics: storedAnalytics.parse(parseJson(row.analytics)),
  privacy: storedPrivacy.parse(parseJson(row.privacy)),
  theme: storedTheme.parse(parseJson(row.theme)),
  skull: storedSkull.parse(parseJson(row.skull)),
  assistant: storedAssistant.parse(parseJson(row.assistant)),
  savedThemes: storedSavedThemes.parse(parseJson(row.saved_themes)) as SavedTheme[],
  recommendations: storedRecommendations.parse(parseJson(row.recommendations)),
  statusBar: storedStatusBar.parse(parseJson(row.status_bar)),
  voice: storedVoice.parse(parseJson(row.voice)),
  updatedAt: row.updated_at,
});

/** Fusion à un niveau : champ omis (undefined) = inchangé, null = effacé. */
function mergeDefined<T extends object>(current: T, patch: Partial<Record<keyof T, unknown>> | undefined): T {
  if (!patch) return current;
  const next = { ...current } as Record<string, unknown>;
  for (const [key, value] of Object.entries(patch)) {
    if (value !== undefined && key in next) next[key] = value;
  }
  return next as T;
}

const DEFAULT_ITEM: Omit<DesktopItem, "id"> = { x: null, y: null, hidden: false, label: null, iconUrl: null };
const ITEM_FIELDS = ["x", "y", "hidden", "label", "iconUrl"] as const;

/** v1.7 : `items` fusionnés par id (null = défaut du champ, reset = suppression) ; `shortcuts` remplacés. */
function mergeDesktop(current: Desktop, patch: { items?: DesktopItemPatch[]; shortcuts?: Desktop["shortcuts"] } | undefined): Desktop {
  if (!patch) return current;
  const items = new Map(current.items.map((item) => [item.id, item]));
  for (const p of patch.items ?? []) {
    if (p.reset) {
      items.delete(p.id);
      continue;
    }
    const next: DesktopItem = { id: p.id, ...DEFAULT_ITEM, ...items.get(p.id) };
    for (const field of ITEM_FIELDS) {
      const value = p[field];
      if (value === undefined) continue;
      (next as Record<string, unknown>)[field] = value === null ? DEFAULT_ITEM[field] : value;
    }
    items.set(p.id, next);
  }
  let shortcuts = current.shortcuts;
  if (patch.shortcuts) {
    // Supprimer un raccourci supprime aussi sa surcharge `shortcut:<id>`.
    const kept = new Set(patch.shortcuts.map((s) => s.id));
    for (const old of current.shortcuts) if (!kept.has(old.id)) items.delete(`shortcut:${old.id}`);
    shortcuts = patch.shortcuts;
  }
  if (items.size > MAX_DESKTOP_ITEMS) throw validationError([{ path: "desktop.items", message: MAX_DESKTOP_ITEMS_MESSAGE }]);
  return { items: [...items.values()], shortcuts };
}

/** v1.10 : fusion par champ ; `noticeVersion` +1 quand `noticeText` change réellement. */
function mergePrivacy(current: Privacy, patch: Partial<Omit<Privacy, "noticeVersion">> | undefined): Privacy {
  const next = mergeDefined(current, patch);
  if (next.noticeText !== current.noticeText) next.noticeVersion = current.noticeVersion + 1;
  return next;
}

/** v1.11 : fusion par champ, `dock` compris. */
function mergeStatusBar(
  current: StatusBar,
  patch: { availability?: Partial<StatusBar["availability"]>; battery?: Partial<StatusBar["battery"]>; wifi?: Partial<StatusBar["wifi"]> } | undefined,
): StatusBar {
  if (!patch) return current;
  return {
    availability: mergeDefined(current.availability, patch.availability),
    battery: mergeDefined(current.battery, patch.battery),
    wifi: mergeDefined(current.wifi, patch.wifi),
  };
}

function mergeTheme(current: Theme, patch: (Partial<Omit<Theme, "dock">> & { dock?: Partial<Theme["dock"]> }) | undefined): Theme {
  if (!patch) return current;
  const { dock, ...rest } = patch;
  return { ...mergeDefined(current, rest), dock: mergeDefined(current.dock, dock) };
}

export const WALLPAPER_IMAGE_REQUIRED = "Choisissez une image de fond d'écran.";
export const WALLPAPER_VIDEO_REQUIRED = "Choisissez une vidéo de fond d'écran.";

/** v1.8.1 : URL d'images de l'objet exposé (clés de `imageVariants`). */
function imageUrls(s: SiteSettings): (string | null)[] {
  return [
    s.avatarUrl,
    s.photoWidget.imageUrl,
    ...s.photoWidget.gallery,
    ...s.wallpaperSlideshow.images,
    ...s.widgets.custom.map((w) => w.imageUrl),
    s.wallpaperImageUrl,
    s.wallpaperVideoPosterUrl,
    ...s.desktop.items.map((i) => i.iconUrl),
    ...s.desktop.shortcuts.map((sc) => sc.iconUrl),
    s.linkedin.bannerUrl,
    s.linkedin.photoUrl,
  ];
}

export type SiteSettingsView = SiteSettings & { imageVariants: Record<string, ImageVariants> };

export type SettingsHooks = {
  /** v1.10 : une durée de conservation ou le quota réduit → purge immédiate des données concernées (même transaction). */
  onAnalyticsReduced?: (next: Analytics, previous: Analytics) => void;
  /** v1.11 : conservation des recommandations rejetées réduite → purge immédiate. */
  onRecommendationsReduced?: (days: number) => void;
  /** v1.12 : conservation des messages vocaux réduite → purge immédiate. */
  onVoiceRetentionReduced?: (days: number) => void;
};

export function createSettingsService(db: Db, variants: VariantResolver = NO_VARIANTS, hooks: SettingsHooks = {}) {
  const view = (s: SiteSettings): SiteSettingsView => ({ ...s, imageVariants: variants.collect(imageUrls(s)) });
  const ensureRow = db.prepare("INSERT OR IGNORE INTO site_settings (id, updated_at) VALUES (1, ?)");
  const selectRow = db.prepare("SELECT * FROM site_settings WHERE id = 1");
  const updateRow = db.prepare(
    `UPDATE site_settings
       SET wallpaper_mode = @wallpaperMode, wallpaper_scene = @wallpaperScene,
           wallpaper_image_url = @wallpaperImageUrl, wallpaper_video_url = @wallpaperVideoUrl,
           wallpaper_video_poster_url = @wallpaperVideoPosterUrl, avatar_url = @avatarUrl, cv_url = @cvUrl,
           photo_widget = @photoWidget, headline = @headline, widgets = @widgets,
           desktop = @desktop, boot = @boot, linkedin = @linkedin,
           accent_color = @accentColor, cv_button = @cvButton, visitor_widget = @visitorWidget, wallpaper_slideshow = @wallpaperSlideshow, analytics = @analytics, privacy = @privacy,
           theme = @theme, skull = @skull, assistant = @assistant, saved_themes = @savedThemes, recommendations = @recommendations,
           status_bar = @statusBar, voice = @voice, updated_at = @updatedAt
     WHERE id = 1`,
  );

  const read = (): SiteSettings => {
    let row = selectRow.get() as SettingsRow | undefined;
    if (!row) {
      ensureRow.run(new Date().toISOString());
      row = selectRow.get() as SettingsRow;
    }
    return toSettings(row);
  };

  return {
    get: (): SiteSettingsView => view(read()),

    update(input: UpdateSettingsInput): SiteSettingsView {
      return db.transaction(() => {
        const current = read();
        const next: SiteSettings = {
          wallpaperMode: input.wallpaperMode ?? current.wallpaperMode,
          wallpaperScene: input.wallpaperScene ?? current.wallpaperScene,
          wallpaperImageUrl: input.wallpaperImageUrl !== undefined ? input.wallpaperImageUrl : current.wallpaperImageUrl,
          wallpaperVideoUrl: input.wallpaperVideoUrl !== undefined ? input.wallpaperVideoUrl : current.wallpaperVideoUrl,
          wallpaperVideoPosterUrl:
            input.wallpaperVideoPosterUrl !== undefined ? input.wallpaperVideoPosterUrl : current.wallpaperVideoPosterUrl,
          avatarUrl: input.avatarUrl !== undefined ? input.avatarUrl : current.avatarUrl,
          cvUrl: input.cvUrl ?? current.cvUrl,
          photoWidget: mergeDefined(current.photoWidget, input.photoWidget),
          headline: mergeDefined(current.headline, input.headline),
          widgets: mergeDefined(current.widgets, input.widgets),
          desktop: mergeDesktop(current.desktop, input.desktop),
          boot: mergeDefined(current.boot, input.boot), // lines remplacées entièrement si fournies
          linkedin: mergeDefined(current.linkedin, input.linkedin), // tableaux remplacés entièrement si fournis
          accentColor: input.accentColor ?? current.accentColor,
          cvButton: mergeDefined(current.cvButton, input.cvButton),
          visitorWidget: mergeDefined(current.visitorWidget, input.visitorWidget),
          wallpaperSlideshow: mergeDefined(current.wallpaperSlideshow, input.wallpaperSlideshow),
          analytics: mergeDefined(current.analytics, input.analytics),
          privacy: mergePrivacy(current.privacy, input.privacy),
          theme: mergeTheme(current.theme, input.theme),
          skull: mergeDefined(current.skull, input.skull), // zones remplacées entièrement si fournies
          assistant: mergeDefined(current.assistant, input.assistant),
          savedThemes: (input.savedThemes as SavedTheme[] | undefined) ?? current.savedThemes,
          recommendations: mergeDefined(current.recommendations, input.recommendations),
          statusBar: mergeStatusBar(current.statusBar, input.statusBar),
          voice: mergeDefined(current.voice, input.voice),
          updatedAt: new Date().toISOString(),
        };
        if (next.wallpaperMode === "image" && next.wallpaperImageUrl === null) {
          throw validationError([{ path: "wallpaperImageUrl", message: WALLPAPER_IMAGE_REQUIRED }]);
        }
        if (next.wallpaperMode === "video" && next.wallpaperVideoUrl === null) {
          throw validationError([{ path: "wallpaperVideoUrl", message: WALLPAPER_VIDEO_REQUIRED }]);
        }
        updateRow.run({
          ...next,
          photoWidget: JSON.stringify(next.photoWidget),
          headline: JSON.stringify(next.headline),
          widgets: JSON.stringify(next.widgets),
          desktop: JSON.stringify(next.desktop),
          boot: JSON.stringify(next.boot),
          linkedin: JSON.stringify(next.linkedin),
          cvButton: JSON.stringify(next.cvButton),
          visitorWidget: JSON.stringify(next.visitorWidget),
          wallpaperSlideshow: JSON.stringify(next.wallpaperSlideshow),
          analytics: JSON.stringify(next.analytics),
          privacy: JSON.stringify(next.privacy),
          theme: JSON.stringify(next.theme),
          skull: JSON.stringify(next.skull),
          assistant: JSON.stringify(next.assistant),
          savedThemes: JSON.stringify(next.savedThemes),
          recommendations: JSON.stringify(next.recommendations),
          statusBar: JSON.stringify(next.statusBar),
          voice: JSON.stringify(next.voice),
        });
        const a = next.analytics;
        const b = current.analytics;
        if (
          a.retentionMonths < b.retentionMonths ||
          a.historyRetentionDays < b.historyRetentionDays ||
          a.replayRetentionDays < b.replayRetentionDays ||
          a.replayQuotaMb < b.replayQuotaMb
        ) {
          hooks.onAnalyticsReduced?.(a, b);
        }
        if (next.recommendations.rejectedRetentionDays < current.recommendations.rejectedRetentionDays) {
          hooks.onRecommendationsReduced?.(next.recommendations.rejectedRetentionDays);
        }
        if (next.voice.retentionDays < current.voice.retentionDays) hooks.onVoiceRetentionReduced?.(next.voice.retentionDays);
        return view(next);
      })();
    },
  };
}

export type SettingsService = ReturnType<typeof createSettingsService>;

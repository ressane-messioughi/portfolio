import { useId, useRef, useState, type ReactNode, type RefObject } from "react";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Eye,
  FileText,
  Film,
  ImagePlus,
  Plus,
  RotateCcw,
  Upload,
  X,
} from "lucide-react";
import { updateSettings } from "@/api/settings";
import type { HeadlineBackdrop, PhotoWidgetSize, SiteSettings, SiteSettingsPatch } from "@/api/types";
import { ACCEPTED_IMAGE_TYPES } from "@/api/uploads";
import { Button, Input, SegmentedControl, Switch, cn } from "@/components/ui";
import { assetUrl, toApiError } from "@/lib/api";
import { usePhotoWidgetSrc, useSettingsStore } from "@/store/settings";
import { toast } from "@/store/toasts";
import { useWindowsStore } from "@/store/windows";
import { cv } from "@/content/cv";
import { getScene, WALLPAPER_SCENES } from "@/wallpaper/scenes";
import { AppScroll } from "../../shared/AppScroll";
import { Avatar } from "../../shared/Avatar";
import { SettingsGroup, SettingsRow } from "../../shared/SettingsGroup";
import { prepareImageForUpload } from "../imageResize";
import { acceptFor, useFileUpload, useImageUpload } from "../useImageUpload";
import { WALLPAPER_PRESETS } from "./wallpapers";
import { AccentPicker } from "./AccentPicker";

const ACCEPT = ACCEPTED_IMAGE_TYPES.join(",");
const TITLE_MAX = 80;
const SUBTITLE_MAX = 160;
const SIZES: { value: PhotoWidgetSize; label: string }[] = [
  { value: "small", label: "Petit" },
  { value: "medium", label: "Moyen" },
  { value: "large", label: "Grand" },
];

const BACKDROPS: { value: HeadlineBackdrop; label: string }[] = [
  { value: "glass", label: "Verre" },
  { value: "none", label: "Aucun" },
];

function UploadProgress({ value }: { value: number | null }) {
  const percent = Math.round((value ?? 0) * 100);
  return (
    <div
      className="mt-2 h-1 w-40 overflow-hidden rounded-full bg-white/10"
      role="progressbar"
      aria-label="Téléversement en cours"
      aria-valuenow={percent}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div className="h-full bg-mac-blue" style={{ width: `${percent}%` }} />
    </div>
  );
}

/** Redimensionnement best effort : en cas d'échec (format non décodable), on envoie le fichier d'origine. */
async function prepareSafely(file: File): Promise<File> {
  try {
    return await prepareImageForUpload(file);
  } catch {
    return file;
  }
}

type Nested = "photoWidget" | "headline" | "widgets" | "cvButton" | "visitorWidget" | "analytics" | "privacy";
const NESTED: Nested[] = ["photoWidget", "headline", "widgets", "cvButton", "visitorWidget", "analytics", "privacy"];

/**
 * Ne garde que ce qui change réellement par rapport aux réglages actuels (objets imbriqués : clé par clé),
 * car le serveur fusionne et refuse un corps vide.
 */
function diffSettings(current: SiteSettings, patch: SiteSettingsPatch): SiteSettingsPatch {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(patch)) {
    if (NESTED.includes(key as Nested)) {
      const base = current[key as Nested] as Record<string, unknown>;
      const changed = Object.fromEntries(
        Object.entries(value as Record<string, unknown>).filter(([k, v]) => base[k] !== v),
      );
      if (Object.keys(changed).length > 0) out[key] = changed;
    } else if (current[key as keyof SiteSettings] !== value) {
      out[key] = value;
    }
  }
  return out as SiteSettingsPatch;
}

/** Tuile de choix (aperçu 16:10, anneau bleu si sélectionnée). */
function Tile({
  label,
  selected,
  onClick,
  testId,
  disabled,
  children,
}: {
  label: string;
  selected: boolean;
  onClick: () => void;
  testId: string;
  disabled?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={selected}
      data-testid={testId}
      className="group flex flex-col items-center gap-1.5 outline-none disabled:opacity-50"
    >
      <span
        className={cn(
          "relative block aspect-[16/10] w-full overflow-hidden rounded-[7px] shadow-[0_0_0_0.5px_rgb(255_255_255/0.15),0_2px_6px_rgb(0_0_0/0.35)] transition-shadow",
          selected
            ? "ring-[3px] ring-mac-blue ring-offset-2 ring-offset-[#1e1e1e]"
            : "group-hover:ring-2 group-hover:ring-white/25 group-focus-visible:ring-[3px] group-focus-visible:ring-mac-blue/80",
        )}
      >
        {children}
        {selected && (
          <span className="absolute right-1.5 bottom-1.5 grid h-[18px] w-[18px] place-items-center rounded-full bg-mac-blue text-white shadow">
            <Check size={11} strokeWidth={3} aria-hidden="true" />
          </span>
        )}
      </span>
      <span className={cn("max-w-full truncate text-[11.5px]", selected ? "text-white" : "text-white/65")}>
        {label}
      </span>
    </button>
  );
}

/** Aperçu miniature du bureau (fond, widget photo, texte d'accueil, calendrier, Dock), mis à jour en direct. */
function DesktopPreview({ settings, draft }: { settings: SiteSettings; draft: { title: string; subtitle: string } }) {
  const photo = usePhotoWidgetSrc();
  const image = settings.wallpaperMode === "image" && settings.wallpaperImageUrl;
  const video = settings.wallpaperMode === "video" && settings.wallpaperVideoUrl;
  const photoSide = { small: 15, medium: 19, large: 25 }[settings.photoWidget.size];
  return (
    <div
      className="relative aspect-[16/10] w-[240px] shrink-0 overflow-hidden rounded-[9px] shadow-[0_0_0_0.5px_rgb(255_255_255/0.2),0_8px_24px_rgb(0_0_0/0.45)]"
      style={image || video ? undefined : { background: getScene(settings.wallpaperScene).preview }}
      data-testid="wallpaper-preview"
      aria-hidden="true"
    >
      {image && <img src={assetUrl(image)} alt="" className="absolute inset-0 h-full w-full object-cover" />}
      {video && (
        <video
          src={assetUrl(video)}
          poster={settings.wallpaperVideoPosterUrl ? assetUrl(settings.wallpaperVideoPosterUrl) : undefined}
          muted
          playsInline
          preload="metadata"
          className="absolute inset-0 h-full w-full bg-black object-cover"
        />
      )}
      <span className="absolute inset-x-0 top-0 h-[6px] bg-black/30" />
      {settings.headline.enabled && (
        <span className="absolute inset-x-6 top-[9px] flex justify-center">
          <span
            className={cn(
              "max-w-full text-center leading-none text-white",
              settings.headline.backdrop === "glass"
                ? "rounded-[3px] bg-[rgb(22_22_24/0.58)] px-[5px] py-[3px] backdrop-blur-sm"
                : "[text-shadow:0_0_4px_rgb(0_0_0/0.6)]",
            )}
          >
            <span className="block truncate text-[7px] font-semibold">{draft.title}</span>
            {draft.subtitle && (
              <span className="mt-[2px] block truncate text-[4.5px] opacity-90">{draft.subtitle}</span>
            )}
          </span>
        </span>
      )}
      <span className="absolute top-[10px] left-[6px] flex flex-col gap-[3px]">
        {settings.photoWidget.enabled && (
          <img
            src={photo}
            alt=""
            className="rounded-[3px] object-cover object-[50%_25%]"
            style={{ width: `${photoSide}%`, minWidth: photoSide * 2.1, height: photoSide * 2.1 }}
          />
        )}
        {settings.widgets.calendar && <span className="block h-[30px] w-[30px] rounded-[3px] bg-black/45" />}
      </span>
      <span className="absolute bottom-[5px] left-1/2 h-[9px] w-[46%] -translate-x-1/2 rounded-[3px] bg-white/25" />
    </div>
  );
}

/** Champ texte avec compteur, enregistré à la sortie du champ ou sur Entrée (PATCH du seul champ modifié). */
function CountedField({
  label,
  value,
  max,
  required,
  disabled,
  testId,
  onDraft,
  onCommit,
  error,
}: {
  label: string;
  value: string;
  max: number;
  required?: boolean;
  disabled?: boolean;
  testId: string;
  onDraft: (value: string) => void;
  onCommit: (value: string) => void;
  error?: string;
}) {
  const id = useId();
  const tooLong = value.length > max;
  const empty = required && value.trim().length === 0;
  const message = error ?? (tooLong ? `${max} caractères maximum.` : empty ? "Ce champ est requis." : null);
  return (
    <div className="px-3.5 py-2.5">
      <div className="mb-1 flex items-baseline justify-between">
        <label htmlFor={id} className="text-[12.5px] text-white/75">
          {label}
        </label>
        <span
          id={`${id}-count`}
          className={cn("text-[11px] tabular-nums", tooLong ? "text-[#ff8a84]" : "text-white/60")}
          aria-live="polite"
        >
          {value.length} / {max}
        </span>
      </div>
      <Input
        id={id}
        value={value}
        disabled={disabled}
        data-testid={testId}
        aria-invalid={message ? true : undefined}
        aria-describedby={message ? `${id}-count ${id}-error` : `${id}-count`}
        onChange={(event) => onDraft(event.target.value)}
        onBlur={() => {
          if (!message) onCommit(value);
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter" && !message) {
            event.preventDefault();
            onCommit(value);
          }
        }}
      />
      {message && (
        <p id={`${id}-error`} role="alert" className="mt-1 text-[12px] text-[#ff8a84]">
          {message}
        </p>
      )}
    </div>
  );
}

/**
 * Admin > Apparence (API v1.5 §6 bis) : fond (scène animée ou image), photo de profil, widget photo, texte
 * d'accueil et widgets. Chaque modification envoie un PATCH limité aux champs changés ; le bureau se met à jour
 * immédiatement (store).
 */
export function AppearanceAdmin() {
  const settings = useSettingsStore((s) => s.settings);
  const setSettings = useSettingsStore((s) => s.setSettings);
  const [saving, setSaving] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const wallpaperUpload = useImageUpload();
  const avatarUpload = useImageUpload();
  const photoUpload = useImageUpload();
  const wallpaperInput = useRef<HTMLInputElement>(null);
  const avatarInput = useRef<HTMLInputElement>(null);
  const photoInput = useRef<HTMLInputElement>(null);
  const galleryUpload = useImageUpload();
  const galleryInput = useRef<HTMLInputElement>(null);
  const slideUpload = useImageUpload();
  const slideInput = useRef<HTMLInputElement>(null);
  const cvUpload = useFileUpload("pdf");
  const videoUpload = useFileUpload("video");
  const posterUpload = useImageUpload();
  const videoInput = useRef<HTMLInputElement>(null);
  const posterInput = useRef<HTMLInputElement>(null);
  const cvInput = useRef<HTMLInputElement>(null);
  const openApp = useWindowsStore((s) => s.open);

  // Brouillons du texte d'accueil : réinitialisés quand la valeur enregistrée change (et seulement alors).
  const [draft, setDraft] = useState({ title: settings.headline.title, subtitle: settings.headline.subtitle ?? "" });
  const [savedHeadline, setSavedHeadline] = useState(settings.headline);
  if (savedHeadline !== settings.headline) {
    setSavedHeadline(settings.headline);
    setDraft({ title: settings.headline.title, subtitle: settings.headline.subtitle ?? "" });
  }

  const isPreset = WALLPAPER_PRESETS.some((p) => p.url === settings.wallpaperImageUrl);
  const customUrl = settings.wallpaperImageUrl && !isPreset ? settings.wallpaperImageUrl : null;
  const imageSelected = settings.wallpaperMode === "image";
  const videoSelected = settings.wallpaperMode === "video";

  const save = async (patch: SiteSettingsPatch, success: string): Promise<boolean> => {
    const changed = diffSettings(settings, patch);
    if (Object.keys(changed).length === 0) return true;
    setSaving(true);
    setFieldErrors({});
    try {
      setSettings(await updateSettings(changed));
      toast.success(success);
      return true;
    } catch (err) {
      const error = toApiError(err);
      if (error.code === "VALIDATION_ERROR" && error.details?.length) {
        setFieldErrors(Object.fromEntries(error.details.map((d) => [d.path, d.message])));
      }
      toast.error("Enregistrement impossible", error.details?.[0]?.message ?? error.message);
      return false;
    } finally {
      setSaving(false);
    }
  };

  const chooseImage = (url: string) =>
    save({ wallpaperMode: "image", wallpaperImageUrl: url }, "Fond d'écran mis à jour");
  const chooseScene = (id: string) => save({ wallpaperMode: "scene", wallpaperScene: id }, "Fond d'écran mis à jour");

  const uploadWith = async (upload: ReturnType<typeof useImageUpload>, file: File | undefined) => {
    if (!file) return null;
    return upload.upload(await prepareSafely(file));
  };

  const busy =
    saving ||
    wallpaperUpload.uploading ||
    avatarUpload.uploading ||
    photoUpload.uploading ||
    cvUpload.uploading ||
    videoUpload.uploading ||
    posterUpload.uploading;
  const scene = getScene(settings.wallpaperScene);
  const currentLabel = videoSelected
    ? "Vidéo"
    : imageSelected
      ? customUrl
        ? "Image personnalisée"
        : (WALLPAPER_PRESETS.find((p) => p.url === settings.wallpaperImageUrl)?.label ?? "Image")
      : scene.label;

  const fileInput = (
    ref: RefObject<HTMLInputElement | null>,
    label: string,
    testId: string,
    onFile: (file: File | undefined) => void,
    accept = ACCEPT,
  ) => (
    <input
      ref={ref}
      type="file"
      accept={accept}
      className="sr-only"
      tabIndex={-1}
      aria-label={label}
      data-testid={testId}
      onChange={(event) => {
        onFile(event.target.files?.[0]);
        event.target.value = "";
      }}
    />
  );

  return (
    <AppScroll>
      <div className="mx-auto max-w-[640px] px-6 pt-5 pb-16" data-testid="admin-appearance">
        <h1 className="mb-5 text-[20px] font-bold tracking-tight text-white">Apparence</h1>

        {/* Aperçu façon Réglages Système > Fond d'écran */}
        <div className="mb-6 flex flex-wrap items-center gap-5">
          <DesktopPreview settings={settings} draft={draft} />
          <div className="min-w-0">
            <p className="text-[15px] font-semibold text-white" data-testid="appearance-current">
              {currentLabel}
            </p>
            <p className="mt-0.5 text-[12px] text-white/55">
              {videoSelected
                ? "Vidéo muette en boucle, en pause quand l'onglet est masqué."
                : imageSelected
                  ? "Image fixe, plein écran."
                  : "Fond animé, en pause quand l'onglet est masqué."}
            </p>
            <SegmentedControl
              className="mt-3"
              label="Type de fond d'écran"
              value={settings.wallpaperMode}
              disabled={busy}
              onChange={(value) => {
                if (value === "scene") void chooseScene(settings.wallpaperScene);
                else if (value === "image") void chooseImage(settings.wallpaperImageUrl ?? WALLPAPER_PRESETS[0].url);
                else if (settings.wallpaperVideoUrl) {
                  void save({ wallpaperMode: "video" }, "Fond d'écran mis à jour");
                } else videoInput.current?.click();
              }}
              options={[
                { value: "scene", label: "Fond animé", testId: "appearance-mode-scene" },
                { value: "image", label: "Image", testId: "appearance-mode-image" },
                { value: "video", label: "Vidéo", testId: "appearance-mode-video" },
              ]}
            />
          </div>
        </div>

        <SettingsGroup
          title="Diaporama"
          testId="appearance-slideshow"
          footer="Fond d'écran qui change tout seul. Les visiteurs peuvent le choisir dans le Centre de contrôle (bureau et iPhone)."
        >
          <SettingsRow
            label="Images du diaporama"
            description={`${settings.wallpaperSlideshow.images.length}/30 · au moins 2 images.`}
          >
            <Button
              size="sm"
              icon={<ImagePlus size={13} aria-hidden="true" />}
              disabled={busy || settings.wallpaperSlideshow.images.length >= 30}
              onClick={() => slideInput.current?.click()}
              data-testid="appearance-slideshow-add"
            >
              {slideUpload.uploading ? `${Math.round((slideUpload.progress ?? 0) * 100)} %` : "Ajouter…"}
            </Button>
          </SettingsRow>
          {settings.wallpaperSlideshow.images.length > 0 && (
            <ul className="flex flex-wrap gap-2 px-3.5 py-2.5" data-testid="appearance-slideshow-images">
              {settings.wallpaperSlideshow.images.map((ref, i, list) => (
                <li
                  key={`${ref}-${i}`}
                  className="group relative h-[54px] w-[86px] overflow-hidden rounded-[8px] hairline"
                >
                  <img src={assetUrl(ref)} alt="" className="size-full object-cover" />
                  <span className="absolute inset-x-0 bottom-0 flex justify-between bg-black/55 p-0.5 opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100">
                    <button
                      type="button"
                      aria-label="Avancer"
                      disabled={busy || i === 0}
                      onClick={() => {
                        const next = [...list];
                        next.splice(i - 1, 0, ...next.splice(i, 1));
                        void save({ wallpaperSlideshow: { images: next } }, "Ordre du diaporama mis à jour");
                      }}
                      className="rounded p-0.5 text-white disabled:opacity-30"
                    >
                      <ChevronLeft size={12} />
                    </button>
                    <button
                      type="button"
                      aria-label="Retirer l'image"
                      disabled={busy}
                      onClick={() =>
                        void save({ wallpaperSlideshow: { images: list.filter((_, k) => k !== i) } }, "Image retirée")
                      }
                      className="rounded p-0.5 text-[#ff8a84]"
                    >
                      <X size={12} />
                    </button>
                    <button
                      type="button"
                      aria-label="Reculer"
                      disabled={busy || i === list.length - 1}
                      onClick={() => {
                        const next = [...list];
                        next.splice(i + 1, 0, ...next.splice(i, 1));
                        void save({ wallpaperSlideshow: { images: next } }, "Ordre du diaporama mis à jour");
                      }}
                      className="rounded p-0.5 text-white disabled:opacity-30"
                    >
                      <ChevronRight size={12} />
                    </button>
                  </span>
                </li>
              ))}
            </ul>
          )}
          <SettingsRow label="Changer d'image toutes les">
            <SegmentedControl
              label="Intervalle du diaporama"
              value={String(settings.wallpaperSlideshow.intervalSec)}
              disabled={busy}
              onChange={(v) => void save({ wallpaperSlideshow: { intervalSec: Number(v) } }, "Intervalle mis à jour")}
              options={[
                { value: "8", label: "8 s" },
                { value: "15", label: "15 s" },
                { value: "30", label: "30 s" },
                { value: "60", label: "1 min" },
                { value: "300", label: "5 min" },
              ]}
            />
          </SettingsRow>
          <SettingsRow label="Proposer dans le Centre de contrôle">
            <Switch
              label="Proposer le diaporama dans le Centre de contrôle"
              checked={settings.wallpaperSlideshow.enabled}
              disabled={busy || settings.wallpaperSlideshow.images.length < 2}
              onChange={(enabled) =>
                void save({ wallpaperSlideshow: { enabled } }, enabled ? "Diaporama proposé" : "Diaporama retiré")
              }
              data-testid="appearance-slideshow-enabled"
            />
          </SettingsRow>
          <SettingsRow label="Fond par défaut" description="Le diaporama remplace le fond choisi ci-dessus.">
            <Switch
              label="Diaporama par défaut"
              checked={settings.wallpaperSlideshow.default}
              disabled={busy || settings.wallpaperSlideshow.images.length < 2}
              onChange={(value) =>
                void save(
                  { wallpaperSlideshow: { default: value } },
                  value ? "Diaporama par défaut" : "Diaporama désactivé par défaut",
                )
              }
              data-testid="appearance-slideshow-default"
            />
          </SettingsRow>
          {fileInput(slideInput, "Ajouter une image au diaporama", "appearance-slideshow-input", (file) => {
            void (async () => {
              const url = await uploadWith(slideUpload, file);
              if (url)
                await save(
                  {
                    wallpaperSlideshow: {
                      images: [...useSettingsStore.getState().settings.wallpaperSlideshow.images, url],
                    },
                  },
                  "Image ajoutée au diaporama",
                );
            })();
          })}
          {(slideUpload.error ?? fieldErrors["wallpaperSlideshow.images"]) && (
            <p role="alert" className="px-3.5 py-2.5 text-[12px] text-[#ff8a84]">
              {slideUpload.error ?? fieldErrors["wallpaperSlideshow.images"]}
            </p>
          )}
        </SettingsGroup>

        <SettingsGroup
          title="Couleur d'accent"
          testId="appearance-accent"
          footer="Boutons, sélections, liens, bascules et anneau de focus de toute l'interface."
        >
          <AccentPicker
            value={settings.accentColor}
            disabled={busy}
            onChange={(accentColor) => void save({ accentColor }, "Couleur d'accent modifiée")}
          />
        </SettingsGroup>

        <SettingsGroup title="Fonds animés" testId="appearance-scenes">
          <div className="grid grid-cols-3 gap-x-3 gap-y-4 p-3.5 sm:grid-cols-4">
            {WALLPAPER_SCENES.map((item) => (
              <Tile
                key={item.id}
                label={item.label}
                selected={!imageSelected && scene.id === item.id}
                disabled={busy}
                onClick={() => void chooseScene(item.id)}
                testId={`appearance-scene-${item.id}`}
              >
                <span className="absolute inset-0" style={{ background: item.preview }} />
              </Tile>
            ))}
          </div>
        </SettingsGroup>

        <SettingsGroup
          title="Images"
          testId="appearance-wallpaper"
          footer="Les images de plus de 5 Mo sont redimensionnées (2560 px max) et converties en WebP avant l'envoi."
        >
          <div
            className="grid grid-cols-3 gap-x-3 gap-y-4 p-3.5 sm:grid-cols-4"
            data-testid="appearance-wallpaper-field"
          >
            {WALLPAPER_PRESETS.map((preset) => (
              <Tile
                key={preset.id}
                label={preset.label}
                selected={imageSelected && settings.wallpaperImageUrl === preset.url}
                disabled={busy}
                onClick={() => void chooseImage(preset.url)}
                testId={`wallpaper-option-${preset.id}`}
              >
                <img src={preset.thumb} alt="" className="h-full w-full object-cover" />
              </Tile>
            ))}
            {customUrl && (
              <Tile
                label="Personnalisée"
                selected={imageSelected}
                disabled={busy}
                onClick={() => void chooseImage(customUrl)}
                testId="wallpaper-option-custom"
              >
                <img src={assetUrl(customUrl)} alt="" className="h-full w-full object-cover" />
              </Tile>
            )}
            <Tile
              label="Ajouter une image…"
              selected={false}
              disabled={busy}
              onClick={() => wallpaperInput.current?.click()}
              testId="wallpaper-option-upload"
            >
              <span className="grid h-full w-full place-items-center bg-white/[0.06] text-white/65">
                {wallpaperUpload.uploading ? (
                  <span className="text-[12px] tabular-nums">
                    {Math.round((wallpaperUpload.progress ?? 0) * 100)} %
                  </span>
                ) : (
                  <Plus size={22} aria-hidden="true" />
                )}
              </span>
            </Tile>
          </div>
          {fileInput(wallpaperInput, "Téléverser un fond d'écran", "wallpaper-upload-input", (file) => {
            void (async () => {
              const url = await uploadWith(wallpaperUpload, file);
              if (url) await chooseImage(url);
            })();
          })}
          {(wallpaperUpload.error ?? fieldErrors.wallpaperImageUrl) && (
            <p role="alert" className="px-3.5 py-2.5 text-[12px] text-[#ff8a84]" data-testid="wallpaper-upload-error">
              {wallpaperUpload.error ?? fieldErrors.wallpaperImageUrl}
            </p>
          )}
        </SettingsGroup>

        <SettingsGroup
          title="Vidéo"
          testId="appearance-video"
          footer="MP4 ou WebM, muette, en boucle (50 Mo maximum). Le poster s'affiche pendant le chargement, en mouvement réduit ou si la vidéo ne peut pas être lue."
        >
          <div className="flex items-center gap-4 px-3.5 py-3.5" data-testid="appearance-video-field">
            <span className="relative grid aspect-video w-[120px] shrink-0 place-items-center overflow-hidden rounded-[6px] bg-black/50 hairline">
              {settings.wallpaperVideoUrl ? (
                <video
                  src={assetUrl(settings.wallpaperVideoUrl)}
                  poster={settings.wallpaperVideoPosterUrl ? assetUrl(settings.wallpaperVideoPosterUrl) : undefined}
                  muted
                  loop
                  playsInline
                  preload="metadata"
                  aria-label="Aperçu de la vidéo de fond"
                  onMouseEnter={(event) => {
                    const preview = event.currentTarget;
                    void (async () => {
                      try {
                        await preview.play();
                      } catch {
                        // Aperçu seulement : lecture refusée sans conséquence.
                      }
                    })();
                  }}
                  onMouseLeave={(event) => event.currentTarget.pause()}
                  className="absolute inset-0 h-full w-full object-cover"
                  data-testid="appearance-video-preview"
                />
              ) : (
                <Film size={22} className="text-white/50" aria-hidden="true" />
              )}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] text-white/90" data-testid="appearance-video-current">
                {settings.wallpaperVideoUrl
                  ? videoSelected
                    ? "Vidéo en fond d'écran"
                    : "Vidéo téléversée"
                  : "Aucune vidéo"}
              </p>
              <p className="mt-0.5 truncate text-[11.5px] text-white/60">
                {settings.wallpaperVideoPosterUrl ? "Poster personnalisé" : "Sans poster"}
              </p>
              {videoUpload.uploading && <UploadProgress value={videoUpload.progress} />}
              {posterUpload.uploading && <UploadProgress value={posterUpload.progress} />}
              {(videoUpload.error ??
                posterUpload.error ??
                fieldErrors.wallpaperVideoUrl ??
                fieldErrors.wallpaperVideoPosterUrl) && (
                <p role="alert" className="mt-1.5 text-[12px] text-[#ff8a84]" data-testid="appearance-video-error">
                  {videoUpload.error ??
                    posterUpload.error ??
                    fieldErrors.wallpaperVideoUrl ??
                    fieldErrors.wallpaperVideoPosterUrl}
                </p>
              )}
            </div>
          </div>
          <SettingsRow label="Vidéo">
            {settings.wallpaperVideoUrl && !videoSelected && (
              <Button
                size="sm"
                disabled={busy}
                onClick={() => void save({ wallpaperMode: "video" }, "Fond d'écran mis à jour")}
                data-testid="appearance-video-use"
              >
                Utiliser
              </Button>
            )}
            <Button
              size="sm"
              icon={<Upload size={13} aria-hidden="true" />}
              disabled={busy}
              onClick={() => videoInput.current?.click()}
              data-testid="appearance-video-upload"
            >
              {videoUpload.uploading ? `${Math.round((videoUpload.progress ?? 0) * 100)} %` : "Choisir une vidéo…"}
            </Button>
            {videoUpload.uploading && (
              <Button size="sm" onClick={videoUpload.cancel} data-testid="appearance-video-cancel">
                Annuler
              </Button>
            )}
          </SettingsRow>
          <SettingsRow
            label="Poster"
            description={
              settings.wallpaperVideoPosterUrl
                ? "Affiché pendant le chargement de la vidéo."
                : "Ajoutez un poster pour un chargement rapide (à défaut : la photo de fond)."
            }
          >
            <Button
              size="sm"
              icon={<ImagePlus size={13} aria-hidden="true" />}
              disabled={busy}
              onClick={() => posterInput.current?.click()}
              data-testid="appearance-video-poster-upload"
            >
              Choisir une image…
            </Button>
            <Button
              size="sm"
              icon={<RotateCcw size={13} aria-hidden="true" />}
              disabled={busy || !settings.wallpaperVideoPosterUrl}
              onClick={() => void save({ wallpaperVideoPosterUrl: null }, "Poster retiré")}
              data-testid="appearance-video-poster-reset"
            >
              Retirer
            </Button>
          </SettingsRow>
          {fileInput(
            videoInput,
            "Téléverser une vidéo de fond",
            "appearance-video-input",
            (file) => {
              if (!file) return;
              void (async () => {
                const url = await videoUpload.upload(file);
                if (url) await save({ wallpaperMode: "video", wallpaperVideoUrl: url }, "Vidéo de fond appliquée");
              })();
            },
            acceptFor("video"),
          )}
          {fileInput(posterInput, "Téléverser le poster de la vidéo", "appearance-video-poster-input", (file) => {
            void (async () => {
              const url = await uploadWith(posterUpload, file);
              if (url) await save({ wallpaperVideoPosterUrl: url }, "Poster mis à jour");
            })();
          })}
        </SettingsGroup>

        <SettingsGroup
          title="Widget photo"
          testId="appearance-photo"
          footer="À gauche du bureau, la photo seule, sans texte. Par défaut : la photo de profil."
        >
          <SettingsRow label="Afficher le widget photo">
            <Switch
              label="Afficher le widget photo"
              checked={settings.photoWidget.enabled}
              disabled={busy}
              onChange={(enabled) =>
                void save({ photoWidget: { enabled } }, enabled ? "Widget photo affiché" : "Widget photo masqué")
              }
              data-testid="appearance-photo-enabled"
            />
          </SettingsRow>
          <SettingsRow label="Taille">
            <SegmentedControl
              label="Taille du widget photo"
              value={settings.photoWidget.size}
              disabled={busy || !settings.photoWidget.enabled}
              onChange={(size) => void save({ photoWidget: { size } }, "Taille du widget mise à jour")}
              options={SIZES.map((s) => ({ ...s, testId: `appearance-photo-size-${s.value}` }))}
            />
          </SettingsRow>
          <SettingsRow
            label="Image"
            description={settings.photoWidget.imageUrl ? "Image dédiée au widget" : "Photo de profil"}
          >
            <Button
              size="sm"
              icon={<Upload size={13} aria-hidden="true" />}
              disabled={busy}
              onClick={() => photoInput.current?.click()}
              data-testid="appearance-photo-image"
            >
              {photoUpload.uploading ? `${Math.round((photoUpload.progress ?? 0) * 100)} %` : "Choisir…"}
            </Button>
            <Button
              size="sm"
              icon={<RotateCcw size={13} aria-hidden="true" />}
              disabled={busy || settings.photoWidget.imageUrl === null}
              onClick={() => void save({ photoWidget: { imageUrl: null } }, "Widget photo : photo de profil")}
              data-testid="appearance-photo-reset"
            >
              Photo de profil
            </Button>
          </SettingsRow>
          {fileInput(photoInput, "Téléverser l'image du widget photo", "appearance-photo-input", (file) => {
            void (async () => {
              const url = await uploadWith(photoUpload, file);
              if (url) await save({ photoWidget: { imageUrl: url } }, "Image du widget mise à jour");
            })();
          })}
          {(photoUpload.error ?? fieldErrors["photoWidget.imageUrl"]) && (
            <p role="alert" className="px-3.5 py-2.5 text-[12px] text-[#ff8a84]">
              {photoUpload.error ?? fieldErrors["photoWidget.imageUrl"]}
            </p>
          )}
          <SettingsRow
            label="Photos supplémentaires"
            description={`Elles défilent de gauche à droite après l'image principale (${settings.photoWidget.gallery.length}/11).`}
          >
            <Button
              size="sm"
              icon={<ImagePlus size={13} aria-hidden="true" />}
              disabled={busy || settings.photoWidget.gallery.length >= 11}
              onClick={() => galleryInput.current?.click()}
              data-testid="appearance-photo-gallery-add"
            >
              {galleryUpload.uploading ? `${Math.round((galleryUpload.progress ?? 0) * 100)} %` : "Ajouter…"}
            </Button>
          </SettingsRow>
          {settings.photoWidget.gallery.length > 0 && (
            <ul className="flex flex-wrap gap-2 px-3.5 py-2.5" data-testid="appearance-photo-gallery">
              {settings.photoWidget.gallery.map((ref, i, list) => {
                const move = (to: number) => {
                  const next = [...list];
                  next.splice(to, 0, ...next.splice(i, 1));
                  void save({ photoWidget: { gallery: next } }, "Ordre des photos mis à jour");
                };
                return (
                  <li
                    key={`${ref}-${i}`}
                    className="group relative size-[72px] overflow-hidden rounded-[10px] hairline"
                  >
                    <img src={assetUrl(ref)} alt="" className="size-full object-cover" />
                    <span className="absolute inset-x-0 bottom-0 flex justify-between bg-black/55 p-0.5 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
                      <button
                        type="button"
                        aria-label="Avancer"
                        disabled={busy || i === 0}
                        onClick={() => move(i - 1)}
                        className="rounded p-0.5 text-white disabled:opacity-30"
                      >
                        <ChevronLeft size={12} />
                      </button>
                      <button
                        type="button"
                        aria-label="Retirer la photo"
                        disabled={busy}
                        onClick={() =>
                          void save({ photoWidget: { gallery: list.filter((_, k) => k !== i) } }, "Photo retirée")
                        }
                        className="rounded p-0.5 text-[#ff8a84]"
                        data-testid="appearance-photo-gallery-remove"
                      >
                        <X size={12} />
                      </button>
                      <button
                        type="button"
                        aria-label="Reculer"
                        disabled={busy || i === list.length - 1}
                        onClick={() => move(i + 1)}
                        className="rounded p-0.5 text-white disabled:opacity-30"
                      >
                        <ChevronRight size={12} />
                      </button>
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
          <SettingsRow label="Défilement automatique" description="Toutes les 6 secondes, en pause au survol.">
            <Switch
              label="Défilement automatique"
              checked={settings.photoWidget.autoplay}
              disabled={busy || settings.photoWidget.gallery.length === 0}
              onChange={(autoplay) =>
                void save(
                  { photoWidget: { autoplay } },
                  autoplay ? "Défilement automatique activé" : "Défilement automatique coupé",
                )
              }
              data-testid="appearance-photo-autoplay"
            />
          </SettingsRow>
          {fileInput(galleryInput, "Ajouter une photo au widget", "appearance-photo-gallery-input", (file) => {
            void (async () => {
              const url = await uploadWith(galleryUpload, file);
              if (url)
                await save(
                  { photoWidget: { gallery: [...useSettingsStore.getState().settings.photoWidget.gallery, url] } },
                  "Photo ajoutée",
                );
            })();
          })}
          {(galleryUpload.error ?? fieldErrors["photoWidget.gallery"]) && (
            <p role="alert" className="px-3.5 py-2.5 text-[12px] text-[#ff8a84]">
              {galleryUpload.error ?? fieldErrors["photoWidget.gallery"]}
            </p>
          )}
        </SettingsGroup>

        <SettingsGroup
          title="Texte d'accueil"
          testId="appearance-headline"
          footer="Centré en haut du bureau. Le fond « Verre » garde le texte lisible sur une image claire. Enregistré à la sortie du champ ou avec Entrée."
        >
          <SettingsRow label="Afficher le texte d'accueil">
            <Switch
              label="Afficher le texte d'accueil"
              checked={settings.headline.enabled}
              disabled={busy}
              onChange={(enabled) =>
                void save({ headline: { enabled } }, enabled ? "Texte d'accueil affiché" : "Texte d'accueil masqué")
              }
              data-testid="appearance-headline-enabled"
            />
          </SettingsRow>
          <SettingsRow label="Fond">
            <SegmentedControl
              label="Fond du texte d'accueil"
              value={settings.headline.backdrop}
              disabled={busy || !settings.headline.enabled}
              onChange={(backdrop) => void save({ headline: { backdrop } }, "Fond du texte d'accueil mis à jour")}
              options={BACKDROPS.map((b) => ({ ...b, testId: `appearance-headline-backdrop-${b.value}` }))}
            />
          </SettingsRow>
          <CountedField
            label="Titre"
            value={draft.title}
            max={TITLE_MAX}
            required
            disabled={busy || !settings.headline.enabled}
            testId="appearance-headline-title"
            error={fieldErrors["headline.title"]}
            onDraft={(title) => setDraft((d) => ({ ...d, title }))}
            onCommit={(title) => void save({ headline: { title: title.trim() } }, "Texte d'accueil mis à jour")}
          />
          <CountedField
            label="Sous-titre (facultatif)"
            value={draft.subtitle}
            max={SUBTITLE_MAX}
            disabled={busy || !settings.headline.enabled}
            testId="appearance-headline-subtitle"
            error={fieldErrors["headline.subtitle"]}
            onDraft={(subtitle) => setDraft((d) => ({ ...d, subtitle }))}
            onCommit={(subtitle) =>
              void save({ headline: { subtitle: subtitle.trim() || null } }, "Texte d'accueil mis à jour")
            }
          />
        </SettingsGroup>

        <SettingsGroup title="Widgets" testId="appearance-widgets">
          <SettingsRow label="Calendrier" description="Jour et date, ouvre Contact.">
            <Switch
              label="Afficher le widget Calendrier"
              checked={settings.widgets.calendar}
              disabled={busy}
              onChange={(calendar) =>
                void save({ widgets: { calendar } }, calendar ? "Calendrier affiché" : "Calendrier masqué")
              }
              data-testid="appearance-widget-calendar"
            />
          </SettingsRow>
          <SettingsRow label="Visiteurs" description="Total des visiteurs uniques (mesure d'audience).">
            <Switch
              label="Afficher le widget Visiteurs sur le bureau"
              checked={settings.visitorWidget.enabled}
              disabled={busy}
              onChange={(enabled) =>
                void save({ visitorWidget: { enabled } }, enabled ? "Widget affiché" : "Widget masqué")
              }
              data-testid="appearance-visitors-enabled"
            />
          </SettingsRow>
          <SettingsRow label="Visiteurs sur iPhone et iPad" description="Écran d'accueil iOS.">
            <Switch
              label="Afficher le widget Visiteurs sur iOS"
              checked={settings.visitorWidget.ios}
              disabled={busy}
              onChange={(ios) => void save({ visitorWidget: { ios } }, "Widget iOS modifié")}
              data-testid="appearance-visitors-ios"
            />
          </SettingsRow>
          <SettingsRow label="Visiteurs du jour" description="Affiche « aujourd'hui » sous le total.">
            <Switch
              label="Afficher les visiteurs du jour"
              checked={settings.visitorWidget.showToday}
              disabled={busy}
              onChange={(showToday) => void save({ visitorWidget: { showToday } }, "Widget modifié")}
              data-testid="appearance-visitors-today"
            />
          </SettingsRow>
        </SettingsGroup>

        <SettingsGroup
          title="Bouton CV"
          testId="appearance-cv-button"
          footer="Télécharge toujours le PDF du CV. L'app CV et la commande « cv download » le proposent dans tous les cas."
        >
          <SettingsRow label="Sur le bureau" description="Sous le texte d'accueil ou en bouton déplaçable.">
            <Switch
              label="Afficher le bouton CV"
              checked={settings.cvButton.enabled}
              disabled={busy}
              onChange={(enabled) =>
                void save({ cvButton: { enabled } }, enabled ? "Bouton CV affiché" : "Bouton CV masqué")
              }
              data-testid="appearance-cv-enabled"
            />
          </SettingsRow>
          <SettingsRow label="Emplacement">
            <SegmentedControl
              label="Emplacement du bouton CV"
              value={settings.cvButton.desktopPlacement}
              onChange={(desktopPlacement) => void save({ cvButton: { desktopPlacement } }, "Emplacement modifié")}
              options={[
                { value: "headline", label: "Sous le texte", testId: "appearance-cv-headline" },
                { value: "widget", label: "Bouton seul", testId: "appearance-cv-widget" },
              ]}
            />
          </SettingsRow>
          <SettingsRow label="Sur iPhone et iPad" description="Écran d'accueil iOS.">
            <Switch
              label="Afficher le bouton CV sur iOS"
              checked={settings.cvButton.ios}
              disabled={busy}
              onChange={(ios) => void save({ cvButton: { ios } }, "Bouton CV iOS modifié")}
              data-testid="appearance-cv-ios"
            />
          </SettingsRow>
          <CvLabelRow
            value={settings.cvButton.label}
            disabled={busy}
            onSave={(label) => save({ cvButton: { label } }, "Libellé enregistré")}
          />
        </SettingsGroup>

        <SettingsGroup
          title="Photo de profil"
          testId="appearance-avatar"
          footer="Utilisée dans le menu, À propos, le CV, Contact, Messages, l'icône « Moi.png » et le widget photo."
        >
          <div className="flex items-center gap-4 px-3.5 py-3.5" data-testid="appearance-avatar-field">
            <div data-testid="avatar-preview">
              <Avatar size={72} className="shadow-[0_6px_16px_rgb(0_0_0/0.45)]" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-[13px] text-white/90">
                {settings.avatarUrl ? "Photo personnalisée" : "Portrait par défaut"}
              </p>
              <p className="mt-0.5 text-[11.5px] text-white/55">
                JPEG, PNG, WebP, GIF ou AVIF. Format carré conseillé.
              </p>
              {avatarUpload.uploading && (
                <div
                  className="mt-2 h-1 w-40 overflow-hidden rounded-full bg-white/10"
                  role="progressbar"
                  aria-label="Téléversement en cours"
                  aria-valuenow={Math.round((avatarUpload.progress ?? 0) * 100)}
                >
                  <div
                    className="h-full bg-mac-blue"
                    style={{ width: `${Math.round((avatarUpload.progress ?? 0) * 100)}%` }}
                  />
                </div>
              )}
              {(avatarUpload.error ?? fieldErrors.avatarUrl) && (
                <p role="alert" className="mt-1.5 text-[12px] text-[#ff8a84]" data-testid="avatar-upload-error">
                  {avatarUpload.error ?? fieldErrors.avatarUrl}
                </p>
              )}
            </div>
          </div>
          <SettingsRow label="Modifier">
            <Button
              size="sm"
              icon={<Upload size={13} aria-hidden="true" />}
              disabled={busy}
              onClick={() => avatarInput.current?.click()}
              data-testid="avatar-upload"
            >
              Choisir une photo…
            </Button>
            <Button
              size="sm"
              icon={<RotateCcw size={13} aria-hidden="true" />}
              disabled={busy || settings.avatarUrl === null}
              onClick={() => void save({ avatarUrl: null }, "Photo de profil réinitialisée")}
              data-testid="appearance-avatar-reset"
            >
              Réinitialiser
            </Button>
          </SettingsRow>
          {fileInput(avatarInput, "Téléverser une photo de profil", "avatar-upload-input", (file) => {
            void (async () => {
              const url = await uploadWith(avatarUpload, file);
              if (url) await save({ avatarUrl: url }, "Photo de profil mise à jour");
            })();
          })}
        </SettingsGroup>

        <SettingsGroup
          title="CV"
          testId="appearance-cv"
          footer="Le PDF s'ouvre dans Aperçu (icône du bureau, Dock, Spotlight) et se télécharge depuis la fenêtre du CV. 10 Mo maximum."
        >
          <div className="flex items-center gap-3.5 px-3.5 py-3.5" data-testid="appearance-cv-field">
            <span className="grid h-12 w-10 shrink-0 place-items-center rounded-[4px] bg-[#fff] text-[#e5484d] shadow-[0_3px_8px_rgb(0_0_0/0.4)]">
              <FileText size={20} aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] text-white/90" data-testid="appearance-cv-current">
                {settings.cvUrl === cv.pdf ? `${cv.fileName} (par défaut)` : "PDF personnalisé"}
              </p>
              <p className="mt-0.5 truncate text-[11.5px] text-white/60">{settings.cvUrl}</p>
              {cvUpload.uploading && <UploadProgress value={cvUpload.progress} />}
              {(cvUpload.error ?? fieldErrors.cvUrl) && (
                <p role="alert" className="mt-1.5 text-[12px] text-[#ff8a84]" data-testid="appearance-cv-error">
                  {cvUpload.error ?? fieldErrors.cvUrl}
                </p>
              )}
            </div>
          </div>
          <SettingsRow label="Fichier">
            <Button
              size="sm"
              icon={<Eye size={13} aria-hidden="true" />}
              onClick={() => openApp("cv")}
              data-testid="appearance-cv-open"
            >
              Ouvrir
            </Button>
            <Button
              size="sm"
              icon={<Upload size={13} aria-hidden="true" />}
              disabled={busy}
              onClick={() => cvInput.current?.click()}
              data-testid="appearance-cv-upload"
            >
              Remplacer le PDF…
            </Button>
            <Button
              size="sm"
              icon={<RotateCcw size={13} aria-hidden="true" />}
              disabled={busy || settings.cvUrl === cv.pdf}
              onClick={() => void save({ cvUrl: cv.pdf }, "CV par défaut rétabli")}
              data-testid="appearance-cv-reset"
            >
              Rétablir le CV par défaut
            </Button>
          </SettingsRow>
          {fileInput(
            cvInput,
            "Téléverser le CV (PDF)",
            "appearance-cv-input",
            (file) => {
              if (!file) return;
              void (async () => {
                const url = await cvUpload.upload(file);
                if (url) await save({ cvUrl: url }, "CV remplacé");
              })();
            },
            acceptFor("pdf"),
          )}
        </SettingsGroup>

        <p className="flex items-center gap-1.5 px-1 text-[11.5px] text-white/60">
          <ImagePlus size={12} aria-hidden="true" /> Les changements s'appliquent immédiatement pour tous les visiteurs.
        </p>
      </div>
    </AppScroll>
  );
}

/** Libellé du bouton CV (1..40), enregistré à la validation. */
function CvLabelRow({
  value,
  disabled,
  onSave,
}: {
  value: string;
  disabled: boolean;
  onSave: (label: string) => Promise<boolean>;
}) {
  const [draft, setDraft] = useState(value);
  const [saved, setSaved] = useState(value);
  if (saved !== value) {
    setSaved(value);
    setDraft(value);
  }
  const label = draft.trim();
  return (
    <SettingsRow label="Libellé">
      <form
        className="flex items-center gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          if (label && label !== value) void onSave(label);
        }}
      >
        <Input
          aria-label="Libellé du bouton CV"
          value={draft}
          maxLength={40}
          onChange={(event) => setDraft(event.target.value)}
          className="w-[220px]"
          data-testid="appearance-cv-label"
        />
        <Button type="submit" size="sm" disabled={disabled || !label || label === value}>
          Enregistrer
        </Button>
      </form>
    </SettingsRow>
  );
}

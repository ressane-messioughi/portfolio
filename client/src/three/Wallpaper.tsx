import { Component, Suspense, useEffect, useState, type ReactNode } from "react";
import { useMotionPreset } from "@/animations";
import { useAfterLoad } from "@/hooks/useAfterLoad";
import { usePrefersReducedMotion } from "@/hooks/usePrefersReducedMotion";
import { assetUrl } from "@/lib/api";
import { videoPoster } from "@/lib/imageVariants";
import { emitWallpaper } from "@/analytics/replayEvents";
import {
  readShellWallpaper,
  releaseShell,
  rememberImageWallpaper,
  rememberSceneWallpaper,
  rememberUrlWallpaper,
  type ShellVariant,
} from "@/lib/wallpaperShell";
import { useSettingsImageVariants, useSettingsStore } from "@/store/settings";
import type { ImageVariants } from "@/api/types";
import { ResponsiveImage } from "@/components/ui/ResponsiveImage";
import { useWallpaperPref } from "@/store/wallpaperPref";
import { useFxStore } from "@/os/actions/fxStore";
import { getScene } from "@/wallpaper/scenes";
import { VideoWallpaper } from "@/wallpaper/VideoWallpaper";
import { StaticWallpaper } from "./StaticWallpaper";

/** Si une scène plante (canvas indisponible…), on garde le fond statique. */
class SceneBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

/** Scène animée du registre `wallpaper/scenes.ts` (identifiant inconnu → « Ville de nuit »). */
function Scene({ id, variant }: { id: string; variant: "desktop" | "mobile" }) {
  const reducedMotion = usePrefersReducedMotion();
  const scene = getScene(id);
  const SceneComponent = scene.component;
  return (
    <SceneBoundary key={scene.id}>
      <Suspense fallback={null}>
        <div className="absolute inset-0" data-testid="wallpaper-scene-root" data-scene={scene.id}>
          <SceneComponent variant={variant} animated={!reducedMotion} />
        </div>
      </Suspense>
    </SceneBoundary>
  );
}

type ImageLayer = { src: string; variants?: ImageVariants; instant: boolean };

/**
 * Image choisie dans l'Admin, plein écran. Déjà affichée par la coquille (même URL, en cache) : visible d'emblée,
 * sans fondu. Sinon : décodée, puis un seul fondu (preset `wallpaperFade`) au-dessus de ce qui est déjà peint ;
 * `onShown` à la fin du fondu. Erreur → `onError` (retour à la scène).
 */
function ImageWallpaper({
  layer: { src, variants, instant },
  variant,
  onShown,
  onError,
}: {
  layer: ImageLayer;
  variant: ShellVariant;
  onShown: () => void;
  onError: () => void;
}) {
  const fade = useMotionPreset("wallpaperFade");
  const [loaded, setLoaded] = useState(false);
  const mobile = variant === "mobile";
  const onLoad = async (image: HTMLImageElement) => {
    if (!instant) {
      try {
        await image.decode(); // fondu sur une image prête : pas d'image vide ou à moitié peinte
      } catch {
        // Décodage refusé (image retirée entre-temps…) : le navigateur la peindra quand même.
      }
    }
    setLoaded(true);
    rememberImageWallpaper(variant, image);
    if (instant) {
      releaseShell();
      onShown();
    } else {
      window.setTimeout(() => {
        releaseShell();
        onShown();
      }, fade.durationMs);
    }
  };
  return (
    <ResponsiveImage
      src={src}
      variants={variants}
      priority={!mobile}
      fetchPriority={mobile ? "low" : "high"}
      sizes="100vw"
      alt=""
      aria-hidden="true"
      draggable={false}
      data-testid="wallpaper-image"
      data-loaded={loaded ? "true" : "false"}
      decoding={instant ? "sync" : "async"}
      onLoad={(event) => void onLoad(event.currentTarget)}
      onError={onError}
      className="absolute inset-0 h-full w-full object-cover select-none"
      style={{
        opacity: instant || loaded ? 1 : 0,
        transition: instant ? undefined : `opacity ${fade.durationMs}ms ${fade.easing}`,
      }}
    />
  );
}

/**
 * Pile d'images : quand le fond change (réglages frais différents du cache, choix dans l'Admin), l'ancienne image
 * reste peinte dessous jusqu'à la fin du fondu de la nouvelle, puis elle est retirée. Jamais de noir entre les deux.
 * `current` nul (photo mobile pas encore autorisée) : on garde ce qui est affiché.
 */
function ImageStack({
  current,
  variant,
  onError,
}: {
  current: ImageLayer | null;
  variant: ShellVariant;
  onError: (src: string) => void;
}) {
  const [layers, setLayers] = useState<ImageLayer[]>(() => (current ? [current] : []));
  if (current && layers[layers.length - 1]?.src !== current.src) {
    setLayers([...layers.filter((layer) => layer.src !== current.src), current]);
  }
  return layers.map((layer) => (
    <ImageWallpaper
      key={layer.src}
      layer={layer}
      variant={variant}
      onShown={() =>
        setLayers((list) =>
          list.slice(
            Math.max(
              0,
              list.findIndex((l) => l.src === layer.src),
            ),
          ),
        )
      }
      onError={() => {
        setLayers((list) => list.filter((l) => l.src !== layer.src));
        onError(layer.src);
      }}
    />
  ));
}

/** Index courant du diaporama : avance toutes les `intervalSec` (figé si l'utilisateur préfère moins d'animations). */
function useSlideIndex(count: number, intervalSec: number): number {
  const [index, setIndex] = useState(0);
  useEffect(() => {
    if (count < 2 || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = window.setInterval(() => setIndex((i) => (i + 1) % count), Math.max(3, intervalSec) * 1000);
    return () => window.clearInterval(timer);
  }, [count, intervalSec]);
  return index;
}

/** Fond d'écran (bureau et mobile) piloté par les réglages : rien d'opaque tant qu'ils sont inconnus (la coquille
 * d'index.html reste visible dessous), puis un seul fond — jamais une scène ou une image par défaut transitoire. */
export function Wallpaper({ variant = "desktop" }: { variant?: ShellVariant }) {
  const known = useSettingsStore((s) => s.known);
  const {
    wallpaperMode,
    wallpaperImageUrl,
    wallpaperScene,
    wallpaperVideoUrl,
    wallpaperVideoPosterUrl,
    wallpaperSlideshow,
  } = useSettingsStore((s) => s.settings);
  const allVariants = useSettingsStore((s) => s.settings.imageVariants);
  const pref = useWallpaperPref((s) => s.pref);
  // v1.10 — fond temporaire d'une action `wallpaper` (jamais enregistré).
  const override = useFxStore((s) => s.wallpaper);
  const baseVariants = useSettingsImageVariants(wallpaperImageUrl);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  // Fond affiché par la coquille au chargement (lu une fois) : s'il est identique, il est déjà en cache.
  const [shell] = useState(() => readShellWallpaper(variant));
  // Mobile : une photo de fond nouvelle (pas en cache) attend la fin du chargement (LCP = widget photo).
  const afterLoad = useAfterLoad();

  // Bascule photo/vidéo du Centre de contrôle (F41) : seulement si les deux médias existent.
  // v1.13 : diaporama (préférence du visiteur si proposé, sinon mode par défaut de l'admin).
  const slides = wallpaperSlideshow.images;
  const slideshowOk = slides.length > 1;
  const slideshow =
    !override &&
    slideshowOk &&
    (pref === "slideshow" ? wallpaperSlideshow.enabled : pref === null && wallpaperSlideshow.default);
  const slideIndex = useSlideIndex(slideshow ? slides.length : 0, wallpaperSlideshow.intervalSec);
  const slideUrl = slideshow ? slides[slideIndex % slides.length]! : null;
  const visitorPref = pref === "slideshow" ? null : pref;
  const effectiveMode = slideshow
    ? "image"
    : (override?.mode ?? (visitorPref && wallpaperImageUrl && wallpaperVideoUrl ? visitorPref : wallpaperMode));
  const imageUrl = override ? override.url : (slideUrl ?? wallpaperImageUrl);
  const imageVariants = slideUrl ? allVariants?.[slideUrl] : baseVariants;
  const videoUrl = override ? override.url : wallpaperVideoUrl;
  const sceneId = override?.mode === "scene" && override.scene ? override.scene : wallpaperScene;
  const imageSrc = effectiveMode === "image" && imageUrl ? assetUrl(imageUrl) : null;
  const showImage = imageSrc !== null && failedSrc !== imageSrc;
  const videoSrc = effectiveMode === "video" && videoUrl ? assetUrl(videoUrl) : null;
  const showVideo = videoSrc !== null && failedSrc !== videoSrc;
  // Poster : celui de l'admin, sinon la variante WebP de la photo de fond (LCP rapide : jamais la vidéo de 8 Mo).
  const posterSrc = videoPoster(wallpaperVideoPosterUrl, wallpaperImageUrl, baseVariants);
  const mode = !known ? "loading" : showVideo ? "video" : showImage ? "image" : "scene";

  const candidates = imageSrc
    ? [imageSrc, ...(imageVariants ? Object.values(imageVariants).map((url) => assetUrl(url)) : [])]
    : [];
  const sameAsShell =
    shell?.kind === "image" &&
    candidates.some((url) => new URL(url, location.href).href === new URL(shell.src, location.href).href);
  const imageAllowed = variant === "desktop" || afterLoad || sameAsShell;

  // Replay v1.11 : fond rejoué depuis l'événement `wallpaper` (image, poster de la vidéo, ou id de la scène).
  useEffect(() => {
    if (mode === "loading") return;
    emitWallpaper(mode, mode === "image" ? imageSrc : mode === "video" ? posterSrc : null, sceneId);
  }, [mode, imageSrc, posterSrc, sceneId]);

  // Scène et vidéo : peintes tout de suite (dégradé statique / poster), la coquille peut partir.
  useEffect(() => {
    if (mode === "scene") {
      rememberSceneWallpaper(variant);
      releaseShell();
    } else if (mode === "video") {
      if (posterSrc) rememberUrlWallpaper(variant, posterSrc);
      releaseShell();
    }
  }, [mode, variant, posterSrc]);

  return (
    <div className="fixed inset-0 z-0" data-testid="wallpaper" data-mode={mode}>
      {mode === "scene" && (
        <>
          <StaticWallpaper />
          <Scene id={sceneId} variant={variant} />
        </>
      )}
      {mode === "video" && videoSrc && (
        <VideoWallpaper key={videoSrc} src={videoSrc} poster={posterSrc} onError={() => setFailedSrc(videoSrc)} />
      )}
      {mode === "image" && imageSrc && (
        <ImageStack
          current={imageAllowed ? { src: imageSrc, variants: imageVariants, instant: sameAsShell } : null}
          variant={variant}
          onError={setFailedSrc}
        />
      )}
    </div>
  );
}

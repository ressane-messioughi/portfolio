import { useEffect } from "react";
import type { DeviceClass } from "@/mobile/useDeviceClass";
import { srcSetOf, variantsOf, videoPoster } from "@/lib/imageVariants";
import { assetUrl } from "@/lib/api";
import { useSettingsStore } from "@/store/settings";

/** `sizes` du widget photo de l'écran d'accueil mobile (doit rester identique à mobile/widgets.tsx). */
export const MOBILE_PHOTO_SIZES = "(max-width: 743px) 50vw, 25vw";
const DEFAULT_PHOTO = "/assets/avatar-hd.webp";

const injected = new Set<string>();

function preloadImage(
  href: string,
  srcSet: string | undefined,
  sizes: string,
  priority: "high" | "auto" = "high",
): void {
  if (injected.has(href)) return;
  injected.add(href);
  const link = document.createElement("link");
  link.rel = "preload";
  link.as = "image";
  link.href = href;
  if (srcSet) {
    link.setAttribute("imagesrcset", srcSet);
    link.setAttribute("imagesizes", sizes);
  }
  link.setAttribute("fetchpriority", priority);
  document.head.append(link);
}

/**
 * Image LCP de l'accueil mobile (widget photo) : préchargée dès que les réglages répondent (ils sont eux-mêmes
 * préchargés par index.html), donc pendant le téléchargement du chunk de l'écran d'accueil et non après.
 * Son URL dépend des réglages (photo de l'admin) : elle ne peut pas être écrite en dur dans index.html.
 */
export function useLcpImagePreload(device: DeviceClass): void {
  const ready = useSettingsStore((s) => s.known);
  const settings = useSettingsStore((s) => s.settings);
  useEffect(() => {
    // Bureau, fond vidéo : le poster (ou la variante WebP de la photo de fond) est l'élément LCP.
    if (ready && device === "desktop" && settings.wallpaperMode === "video" && settings.wallpaperVideoUrl) {
      const poster = videoPoster(
        settings.wallpaperVideoPosterUrl,
        settings.wallpaperImageUrl,
        variantsOf(settings.imageVariants, settings.wallpaperImageUrl),
      );
      // Priorité normale : l'image plein écran n'est pas retenue comme LCP, le widget photo (prioritaire) l'est.
      if (poster) preloadImage(poster, undefined, "100vw", "auto");
      return;
    }
    if (!ready || device === "desktop" || !settings.photoWidget.enabled) return;
    // Lien profond (#/projets…) : une app recouvre l'accueil, son image passe avant le widget.
    if (window.location.hash.length > 2) return;
    const url = settings.photoWidget.imageUrl ?? settings.avatarUrl ?? DEFAULT_PHOTO;
    preloadImage(assetUrl(url), srcSetOf(variantsOf(settings.imageVariants, url)), MOBILE_PHOTO_SIZES);
  }, [ready, device, settings]);
}

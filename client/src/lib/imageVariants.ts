import type { ImageVariants, ImageVariantsMap } from "@/api/types";
import { ASSET_VARIANTS } from "@/content/assetVariants";
import { assetUrl } from "./api";

/** Variantes générées au build pour une image de public/assets (scripts/image-variants.mjs). */
export function staticVariantsOf(url: string | null | undefined): ImageVariants | undefined {
  return url ? ASSET_VARIANTS[url] : undefined;
}

/** Variantes d'une URL d'image : table `imageVariants` de l'API (v1.8.1), sinon variantes statiques de /assets. */
export function variantsOf(
  map: ImageVariantsMap | undefined,
  url: string | null | undefined,
): ImageVariants | undefined {
  if (!url) return undefined;
  return map?.[url] ?? staticVariantsOf(url);
}

/** `srcset` 480w/960w/1600w, ou undefined sans variantes. */
export function srcSetOf(variants: ImageVariants | undefined): string | undefined {
  if (!variants) return undefined;
  return `${assetUrl(variants.w480)} 480w, ${assetUrl(variants.w960)} 960w, ${assetUrl(variants.w1600)} 1600w`;
}

/** Poster de la vidéo de fond : réglage explicite, sinon variante w960/w1600 (selon l'écran) de la photo de fond. */
export function videoPoster(
  posterUrl: string | null,
  imageUrl: string | null,
  variants: ImageVariants | undefined,
): string | null {
  if (posterUrl) return assetUrl(posterUrl);
  if (!imageUrl) return null;
  if (!variants) return assetUrl(imageUrl);
  const wide = window.innerWidth * (window.devicePixelRatio || 1) > 1200;
  return assetUrl(wide ? variants.w1600 : variants.w960);
}

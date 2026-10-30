import { forwardRef, type ImgHTMLAttributes } from "react";
import type { ImageVariants } from "@/api/types";
import { assetUrl } from "@/lib/api";
import { srcSetOf, staticVariantsOf } from "@/lib/imageVariants";

type Props = Omit<ImgHTMLAttributes<HTMLImageElement>, "src" | "srcSet"> & {
  src: string;
  variants?: ImageVariants;
  /** Image LCP : chargement immédiat et prioritaire. Sinon : lazy. */
  priority?: boolean;
};

/**
 * Image responsive (F43) : `srcset` WebP + `sizes`, `decoding="async"`, lazy sauf l'image LCP
 * (`fetchpriority="high"`). Sans variantes fournies : variantes statiques de /assets s'il y en a, sinon l'URL
 * d'origine. Renseigner width/height (ou un ratio CSS) contre le CLS.
 */
export const ResponsiveImage = forwardRef<HTMLImageElement, Props>(function ResponsiveImage(
  { src, variants, priority = false, sizes = "100vw", alt = "", ...rest },
  ref,
) {
  const srcSet = srcSetOf(variants ?? staticVariantsOf(src));
  return (
    <img
      ref={ref}
      src={assetUrl(src)}
      srcSet={srcSet}
      sizes={srcSet ? sizes : undefined}
      alt={alt}
      loading={priority ? "eager" : "lazy"}
      fetchPriority={priority ? "high" : "auto"}
      decoding="async"
      {...rest}
    />
  );
});

import { useState } from "react";
import { FolderCode } from "lucide-react";
import type { ImageVariants } from "@/api/types";
import { cn } from "@/components/ui";
import { ResponsiveImage } from "@/components/ui/ResponsiveImage";

/** Image de couverture, ou visuel de remplacement dégradé si absente / en erreur. */
export function ProjectCover({
  src,
  title,
  className,
  variants,
  sizes = "(max-width: 743px) 100vw, 480px",
  priority = false,
}: {
  src: string | null;
  title: string;
  className?: string;
  variants?: ImageVariants;
  sizes?: string;
  /** Image LCP probable (première vignette, page détail) : chargée tout de suite, en priorité haute. */
  priority?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) {
    return (
      <div
        className={cn(
          "flex h-full w-full items-center justify-center bg-[radial-gradient(circle_at_30%_20%,rgb(59_130_246/0.45),transparent_60%),radial-gradient(circle_at_80%_90%,rgb(124_58_237/0.4),transparent_55%)]",
          className,
        )}
      >
        <span className="flex flex-col items-center gap-2 text-white/70">
          <FolderCode size={30} strokeWidth={1.5} />
          <span className="max-w-[80%] truncate text-[12px] font-medium">{title}</span>
        </span>
      </div>
    );
  }
  return (
    <ResponsiveImage
      src={src}
      variants={variants}
      sizes={sizes}
      priority={priority}
      alt=""
      onError={() => setFailed(true)}
      className={cn(
        "h-full w-full object-cover object-top transition-transform duration-500 group-hover:scale-[1.03]",
        className,
      )}
    />
  );
}

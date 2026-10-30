import type { CSSProperties, ReactNode } from "react";
import type { ImageVariants } from "@/api/types";
import { ResponsiveImage } from "@/components/ui/ResponsiveImage";
import { ASPECT_RATIO, isMediaUrl, rectStyle, type Bubble, type ComicPage, type Panel } from "./comics";

const PANEL_BG: Record<Panel["background"], string> = { white: "#ffffff", black: "#111111", paper: "#f3ead7" };
/** Taille du texte relative à la largeur de la planche (unités de conteneur) : lisible à toute taille. */
const FONT_SIZE: Record<Bubble["fontSize"], string> = { sm: "2.1cqw", md: "2.7cqw", lg: "3.5cqw" };
const INK = "#141414";

/** Pointe de bulle (SVG), placée hors du cadre selon `tail`. */
function Tail({ bubble }: { bubble: Bubble }) {
  if (bubble.tail === "none" || bubble.kind === "caption") return null;
  const thought = bubble.kind === "thought";
  const pos: Record<Exclude<Bubble["tail"], "none">, CSSProperties> = {
    "bottom-left": { left: "18%", top: "100%", transform: "translateY(-2px)" },
    "bottom-right": { right: "18%", top: "100%", transform: "translateY(-2px) scaleX(-1)" },
    "top-left": { left: "18%", bottom: "100%", transform: "translateY(2px) scaleY(-1)" },
    "top-right": { right: "18%", bottom: "100%", transform: "translateY(2px) scale(-1)" },
    left: { right: "100%", top: "55%", transform: "translateX(2px) rotate(90deg)" },
    right: { left: "100%", top: "55%", transform: "translateX(-2px) rotate(-90deg)" },
  };
  return (
    <svg
      viewBox="0 0 24 24"
      className="pointer-events-none absolute"
      style={{ width: "1.6em", height: "1.6em", ...pos[bubble.tail] }}
      aria-hidden="true"
    >
      {thought ? (
        <>
          <circle cx="9" cy="6" r="4" fill="#fff" stroke={INK} strokeWidth="1.6" />
          <circle cx="4" cy="16" r="2.5" fill="#fff" stroke={INK} strokeWidth="1.6" />
        </>
      ) : (
        <path d="M4 0 L 2 22 L 16 0" fill="#fff" stroke={INK} strokeWidth="1.8" strokeLinejoin="round" />
      )}
    </svg>
  );
}

const BURST =
  "50,0 58,22 80,8 72,32 100,30 78,48 98,66 72,64 80,92 58,74 50,100 42,74 20,92 28,64 2,66 22,48 0,30 28,32 20,8 42,22";

export function BubbleView({ bubble, style }: { bubble: Bubble; style?: CSSProperties }) {
  const base: CSSProperties = { ...rectStyle(bubble), fontSize: FONT_SIZE[bubble.fontSize], color: INK, ...style };
  if (bubble.kind === "shout") {
    return (
      <div className="absolute grid place-items-center" style={base}>
        <svg
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          className="absolute inset-0 h-full w-full"
          aria-hidden="true"
        >
          <polygon points={BURST} fill="#fff" stroke={INK} strokeWidth="2.2" vectorEffect="non-scaling-stroke" />
        </svg>
        <p className="relative px-[18%] text-center leading-tight font-extrabold break-words uppercase">
          {bubble.text}
        </p>
      </div>
    );
  }
  const shape =
    bubble.kind === "caption"
      ? "rounded-[2px] bg-[#fff3b0] text-left"
      : bubble.kind === "thought"
        ? "rounded-[50%] bg-white text-center"
        : "rounded-[1.1em] bg-white text-center";
  return (
    <div
      className={`absolute flex items-center justify-center border-[1.5px] px-[0.6em] py-[0.35em] ${shape}`}
      style={{ ...base, borderColor: INK }}
    >
      <p className="w-full leading-snug font-medium break-words whitespace-pre-line">{bubble.text}</p>
      <Tail bubble={bubble} />
    </div>
  );
}

export function PanelView({
  panel,
  variants,
  priority,
  children,
}: {
  panel: Panel;
  variants?: Record<string, ImageVariants>;
  priority?: boolean;
  children?: ReactNode;
}) {
  return (
    <div className="absolute" style={rectStyle(panel)}>
      <div
        className="absolute inset-0 overflow-hidden border-2"
        style={{ background: PANEL_BG[panel.background], borderColor: INK }}
      >
        {isMediaUrl(panel.imageUrl) && (
          <ResponsiveImage
            src={panel.imageUrl}
            variants={variants?.[panel.imageUrl]}
            priority={priority}
            sizes="50vw"
            alt=""
            className="h-full w-full"
            style={{
              objectFit: panel.fit,
              objectPosition: `${Number.isFinite(panel.focalX) ? panel.focalX : 50}% ${Number.isFinite(panel.focalY) ? panel.focalY : 50}%`,
            }}
            draggable={false}
          />
        )}
      </div>
      {/* Bulles non rognées : la pointe peut déborder de la case, comme en BD. */}
      {panel.bubbles.map((bubble) => (
        <BubbleView key={bubble.id} bubble={bubble} />
      ))}
      {children}
    </div>
  );
}

/** Planche complète, au ratio de son `aspect` ; `children` = calque d'édition éventuel. */
export function ComicPageView({
  page,
  variants,
  priority,
  className,
  children,
  label,
}: {
  page: ComicPage;
  variants?: Record<string, ImageVariants>;
  priority?: boolean;
  className?: string;
  children?: ReactNode;
  label?: string;
}) {
  return (
    <div
      className={`relative overflow-hidden bg-[#fbf8f1] shadow-[0_8px_30px_rgb(0_0_0/0.35)] select-none ${className ?? ""}`}
      style={{ aspectRatio: String(ASPECT_RATIO[page.aspect]), containerType: "inline-size" }}
      role={label ? "group" : undefined}
      aria-label={label}
    >
      {page.panels.map((panel) => (
        <PanelView key={panel.id} panel={panel} variants={variants} priority={priority} />
      ))}
      {children}
    </div>
  );
}

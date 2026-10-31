import { useEffect, useRef, useState, type PointerEvent } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { PhotoSlide } from "@/store/settings";
import { cn } from "./cn";
import { ResponsiveImage } from "./ResponsiveImage";

const SWIPE = 36;
const AUTOPLAY_MS = 6000;

/**
 * v1.13 : photos du widget qui défilent de gauche à droite (glisser au doigt ou à la souris, flèches au survol,
 * points). Un simple appui sans glisser déclenche `onTap`. Défilement auto si `autoplay`
 * (en pause au survol, coupé si l'utilisateur préfère moins d'animations).
 */
export function PhotoSlides({
  slides,
  sizes,
  priority,
  autoplay,
  onTap,
  label,
  testId,
  imageTestId,
  className,
}: {
  slides: PhotoSlide[];
  sizes: string;
  priority?: boolean;
  autoplay: boolean;
  /** Appui sans glisser (sinon le clic remonte normalement au parent). */
  onTap?: () => void;
  label: string;
  testId?: string;
  imageTestId?: string;
  className?: string;
}) {
  const count = slides.length;
  const [index, setIndex] = useState(0);
  const [failed, setFailed] = useState<Set<string>>(() => new Set());
  const [dx, setDx] = useState(0);
  const [hover, setHover] = useState(false);
  const gesture = useRef<{ x: number; y: number; id: number; horizontal: boolean | null } | null>(null);
  const moved = useRef(false);
  const current = Math.min(index, count - 1);
  const go = (next: number) => setIndex(((next % count) + count) % count);

  useEffect(() => {
    if (!autoplay || count < 2 || hover || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = window.setInterval(() => setIndex((i) => (i + 1) % count), AUTOPLAY_MS);
    return () => window.clearInterval(timer);
  }, [autoplay, count, hover]);

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    moved.current = false;
    if (count < 2 || e.button !== 0) return;
    // Le glisser horizontal appartient au diaporama (pas au déplacement du widget ni aux pages de l'accueil).
    if (e.pointerType !== "mouse") e.stopPropagation();
    gesture.current = { x: e.clientX, y: e.clientY, id: e.pointerId, horizontal: null };
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const g = gesture.current;
    if (!g || g.id !== e.pointerId) return;
    const mx = e.clientX - g.x;
    const my = e.clientY - g.y;
    if (g.horizontal === null && Math.hypot(mx, my) > 6) {
      g.horizontal = Math.abs(mx) > Math.abs(my) && e.pointerType !== "mouse";
      if (g.horizontal) e.currentTarget.setPointerCapture(e.pointerId);
    }
    if (g.horizontal) {
      e.stopPropagation();
      moved.current = true;
      setDx(mx);
    }
  };
  const onPointerEnd = (e: PointerEvent<HTMLDivElement>) => {
    const g = gesture.current;
    gesture.current = null;
    if (!g?.horizontal) return;
    e.stopPropagation();
    if (dx <= -SWIPE) go(current + 1);
    else if (dx >= SWIPE) go(current - 1);
    setDx(0);
  };

  return (
    <div
      role="group"
      aria-roledescription="carrousel"
      aria-label={label}
      data-testid={testId}
      className={cn("group/slides absolute inset-0 overflow-hidden", className)}
      style={{ touchAction: count > 1 ? "pan-y" : undefined }}
      onPointerEnter={(e) => e.pointerType === "mouse" && setHover(true)}
      onPointerLeave={() => setHover(false)}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerEnd}
      onPointerCancel={onPointerEnd}
      onClick={(e) => {
        if (moved.current) {
          e.stopPropagation();
          moved.current = false;
          return;
        }
        onTap?.();
      }}
    >
      <div
        className={cn(
          "flex h-full",
          dx === 0 && "transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]",
        )}
        style={{ transform: `translate3d(calc(${-current * 100}% + ${dx}px), 0, 0)` }}
      >
        {slides.map((slide, i) =>
          failed.has(slide.src) ? (
            <div key={`${slide.src}-${i}`} className="h-full w-full shrink-0" />
          ) : (
            <ResponsiveImage
              key={`${slide.src}-${i}`}
              src={slide.src}
              variants={slide.variants}
              sizes={sizes}
              priority={priority && i === 0}
              alt=""
              draggable={false}
              aria-hidden={i !== current}
              data-testid={i === 0 ? imageTestId : undefined}
              onError={() => setFailed((f) => new Set(f).add(slide.src))}
              className="h-full w-full shrink-0 object-cover object-[50%_25%] select-none"
            />
          ),
        )}
      </div>
      {count > 1 && (
        <>
          {(["prev", "next"] as const).map((dir) => (
            <span
              key={dir}
              role="button"
              tabIndex={-1}
              aria-label={dir === "prev" ? "Photo précédente" : "Photo suivante"}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                go(current + (dir === "next" ? 1 : -1));
              }}
              className={cn(
                "absolute top-1/2 grid size-7 -translate-y-1/2 place-items-center rounded-full bg-black/35 text-white opacity-0 backdrop-blur-md transition-opacity group-hover/slides:opacity-100 hover:bg-black/55 [@media(pointer:coarse)]:hidden",
                dir === "prev" ? "left-2" : "right-2",
              )}
              data-testid={`photo-slides-${dir}`}
            >
              {dir === "prev" ? <ChevronLeft size={16} /> : <ChevronRight size={16} />}
            </span>
          ))}
          <span
            className="pointer-events-none absolute inset-x-0 bottom-2 flex justify-center gap-1.5"
            aria-hidden="true"
          >
            {slides.map((_, i) => (
              <span
                key={i}
                className={cn(
                  "size-1.5 rounded-full shadow-[0_0_2px_rgb(0_0_0/0.5)] transition-colors",
                  i === current ? "bg-white" : "bg-white/45",
                )}
              />
            ))}
          </span>
          <span className="sr-only" aria-live="polite">
            Photo {current + 1} sur {count}
          </span>
        </>
      )}
    </div>
  );
}

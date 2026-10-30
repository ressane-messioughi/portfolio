import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { assetUrl } from "@/lib/api";
import { ASPECT_RATIO, isMediaUrl, type Comic } from "./comics";
import { ComicPageView } from "./ComicPageView";

export type ComicReaderProps = {
  comic: Pick<Comic, "title" | "pages" | "readingDirection" | "imageVariants">;
  /** Index de page initial (0). */
  initialPage?: number;
  onPageChange?: (pageIndex: number) => void;
  /** Désactive la double page (aperçu de l'éditeur). */
  singlePage?: boolean;
  /** Donne le focus au lecteur à l'ouverture (défaut true). */
  autoFocus?: boolean;
};

const BAR_H = 52;
const PAD = 24;
const SWIPE_PX = 50;

/**
 * Lecteur page par page : ←/→ (inversés en `rtl`), balayage tactile, double page en paysage large
 * (couverture seule puis paires), préchargement des images de la planche suivante.
 */
export function ComicReader({
  comic,
  initialPage = 0,
  onPageChange,
  singlePage = false,
  autoFocus = true,
}: ComicReaderProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const pointerStart = useRef<{ x: number; y: number } | null>(null);
  const rtl = comic.readingDirection === "rtl";
  const pages = comic.pages;

  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    // Focus au montage : ←/→ fonctionnent sans clic préalable.
    if (autoFocus) el.focus({ preventScroll: true });
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      setSize({ w: width, h: height });
    });
    observer.observe(el);
    return () => observer.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const stageW = Math.max(0, size.w - PAD * 2);
  const stageH = Math.max(0, size.h - BAR_H - PAD * 2);
  const spread =
    !singlePage && stageW >= 860 && stageW / Math.max(1, stageH) > 1.25 && pages.every((p) => p.aspect !== "landscape");

  /** Groupes affichés ensemble : [0], [1, 2], [3, 4]… en double page ; [i] sinon. */
  const groups = useMemo(() => {
    if (!spread) return pages.map((_, i) => [i]);
    const result: number[][] = pages.length > 0 ? [[0]] : [];
    for (let i = 1; i < pages.length; i += 2) result.push(i + 1 < pages.length ? [i, i + 1] : [i]);
    return result;
  }, [pages, spread]);

  const [pageIndex, setPageIndex] = useState(() => Math.min(Math.max(0, initialPage), Math.max(0, pages.length - 1)));
  const groupIndex = Math.max(
    0,
    groups.findIndex((g) => g.includes(pageIndex)),
  );
  const group = groups[groupIndex] ?? [];

  const goToGroup = (index: number) => {
    const target = groups[Math.min(Math.max(0, index), groups.length - 1)];
    if (!target) return;
    setPageIndex(target[0]);
    onPageChange?.(target[0]);
  };
  const next = () => goToGroup(groupIndex + 1);
  const prev = () => goToGroup(groupIndex - 1);

  // Préchargement : images de la planche (ou paire) suivante.
  useEffect(() => {
    const upcoming = groups[groupIndex + 1] ?? [];
    for (const index of upcoming) {
      for (const panel of pages[index]?.panels ?? []) {
        if (!isMediaUrl(panel.imageUrl)) continue;
        const image = new Image();
        image.decoding = "async";
        image.src = assetUrl(comic.imageVariants[panel.imageUrl]?.w960 ?? panel.imageUrl);
      }
    }
  }, [groups, groupIndex, pages, comic.imageVariants]);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const forward = rtl ? "ArrowLeft" : "ArrowRight";
    const backward = rtl ? "ArrowRight" : "ArrowLeft";
    if (event.key === forward || event.key === "PageDown" || event.key === " ") {
      event.preventDefault();
      next();
    } else if (event.key === backward || event.key === "PageUp") {
      event.preventDefault();
      prev();
    } else if (event.key === "Home") {
      event.preventDefault();
      goToGroup(0);
    } else if (event.key === "End") {
      event.preventDefault();
      goToGroup(groups.length - 1);
    }
  };

  const onPointerDown = (event: PointerEvent) => {
    if (event.pointerType !== "mouse") pointerStart.current = { x: event.clientX, y: event.clientY };
  };
  const onPointerUp = (event: PointerEvent) => {
    const start = pointerStart.current;
    pointerStart.current = null;
    if (!start) return;
    const dx = event.clientX - start.x;
    if (Math.abs(dx) < SWIPE_PX || Math.abs(dx) < Math.abs(event.clientY - start.y)) return;
    // Balayage vers la gauche = page suivante (sens inverse en rtl).
    if (dx < 0 !== rtl) next();
    else prev();
  };

  // Taille des planches : la plus grande qui tient dans la scène.
  const shown = rtl ? [...group].reverse() : group;
  const ratios = shown.map((i) => ASPECT_RATIO[pages[i].aspect]);
  const totalRatio = ratios.reduce((sum, r) => sum + r, 0) || 1;
  const pageH = Math.min(stageH, stageW / totalRatio);

  const first = group[0] ?? 0;
  const last = group[group.length - 1] ?? 0;
  const indicator =
    pages.length === 0
      ? "Aucune page"
      : group.length > 1
        ? `Pages ${first + 1}–${last + 1} sur ${pages.length}`
        : `Page ${first + 1} sur ${pages.length}`;
  const atStart = groupIndex <= 0;
  const atEnd = groupIndex >= groups.length - 1;
  // Bouton de gauche = précédent en ltr, suivant en rtl.
  const left = rtl
    ? { action: next, label: "Page suivante", disabled: atEnd, testId: "book-next" }
    : { action: prev, label: "Page précédente", disabled: atStart, testId: "book-prev" };
  const right = rtl
    ? { action: prev, label: "Page précédente", disabled: atStart, testId: "book-prev" }
    : { action: next, label: "Page suivante", disabled: atEnd, testId: "book-next" };
  const navBtn =
    "grid h-8 w-8 cursor-pointer place-items-center rounded-full text-white/85 outline-none hover:bg-white/10 focus-visible:ring-2 focus-visible:ring-mac-blue disabled:cursor-default disabled:opacity-35";

  return (
    <div
      ref={rootRef}
      tabIndex={0}
      onKeyDown={onKeyDown}
      onPointerDown={onPointerDown}
      onPointerUp={onPointerUp}
      role="region"
      aria-roledescription="lecteur de bande dessinée"
      aria-label={comic.title}
      data-testid="book-reader"
      data-spread={spread ? "true" : "false"}
      data-page={first + 1}
      data-direction={comic.readingDirection}
      data-theme="dark"
      className="relative flex h-full flex-col bg-[#1c1c1e] outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-mac-blue"
      style={{ touchAction: "pan-y" }}
    >
      <div className="flex min-h-0 flex-1 items-center justify-center" style={{ padding: PAD }}>
        {pageH > 0 && (
          <div key={groupIndex} className="flex" style={{ height: pageH }}>
            {shown.map((index, i) => (
              <div key={pages[index].id} style={{ height: pageH, width: pageH * ratios[i] }}>
                <ComicPageView
                  page={pages[index]}
                  variants={comic.imageVariants}
                  priority={groupIndex === 0}
                  label={`Page ${index + 1}`}
                  className="h-full w-full"
                />
              </div>
            ))}
          </div>
        )}
      </div>
      <div
        className="flex shrink-0 items-center justify-center gap-3 border-t border-white/[0.08] px-4"
        style={{ height: BAR_H }}
      >
        <button
          type="button"
          onClick={left.action}
          disabled={left.disabled}
          aria-label={left.label}
          className={navBtn}
          data-testid={left.testId}
        >
          <ChevronLeft size={18} aria-hidden="true" />
        </button>
        <input
          type="range"
          min={0}
          max={Math.max(0, groups.length - 1)}
          value={rtl ? groups.length - 1 - groupIndex : groupIndex}
          onChange={(event) => {
            const value = Number(event.target.value);
            goToGroup(rtl ? groups.length - 1 - value : value);
          }}
          aria-label="Aller à la page"
          aria-valuetext={indicator}
          disabled={groups.length < 2}
          className="mac-slider w-[min(320px,40%)] cursor-pointer"
          data-testid="book-slider"
        />
        <button
          type="button"
          onClick={right.action}
          disabled={right.disabled}
          aria-label={right.label}
          className={navBtn}
          data-testid={right.testId}
        >
          <ChevronRight size={18} aria-hidden="true" />
        </button>
        <p className="min-w-28 text-[12px] text-white/70 tabular-nums" aria-live="polite" data-testid="book-indicator">
          {indicator}
        </p>
      </div>
    </div>
  );
}

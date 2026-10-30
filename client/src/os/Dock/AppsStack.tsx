import { useEffect, useRef, type CSSProperties, type KeyboardEvent } from "react";
import type { DockPosition } from "@/api/types";
import { createPortal } from "react-dom";
import { m } from "framer-motion";
import { useMotionPreset } from "@/animations";
import { visibleApps, type AppDefinition } from "@/apps/registry";
import { useFetch } from "@/hooks/useFetch";
import { useIsAuthenticated } from "@/store/auth";
import { useWindowsStore } from "@/store/windows";
import { useColorScheme } from "@/store/theme";
import { getDockIconRect } from "../dockRegistry";
import { prefetchApp } from "../prefetch";

/** Page publiée affichée dans le dossier « Applications » (`showInDock`, API §6 quindecies). */
type DockPage = { slug: string; title: string; icon: string | null; showInDock: boolean };
type PagesResponse = { items: DockPage[] };

/** Apps jamais listées : jeux (dans « Jeux »), Aperçu (s'ouvre avec un document). */
const HIDDEN = new Set(["snake", "chess", "tetris", "preview"]);
const COLUMNS = 5;
const CELL = 92;
/** Au-delà de 20 éléments (4 rangées), la pile défile, comme les piles macOS. */
const MAX_ROWS = 4;

type Entry = { key: string; title: string; icon: string; open: () => void; prefetch?: () => void };

/**
 * Pile « Applications » du Dock (F72) en grille : matériau translucide, flèche vers l'icône du dossier, défilement
 * au-delà de 20 éléments. Clavier : flèches dans la grille, Entrée ouvre, Échap ferme et rend le focus au Dock.
 */
export function AppsStack({ onClose, position }: { onClose: () => void; position: DockPosition }) {
  const preset = useMotionPreset("menuDropdown");
  const scheme = useColorScheme();
  const authenticated = useIsAuthenticated();
  const open = useWindowsStore((s) => s.open);
  const pages = useFetch<PagesResponse>("/api/pages");
  const grid = useRef<HTMLDivElement>(null);

  const apps: AppDefinition[] = visibleApps(authenticated)
    .filter((app) => !HIDDEN.has(app.id) && !(authenticated && app.id === "login"))
    .sort((a, b) => a.title.localeCompare(b.title, "fr"));
  const entries: Entry[] = [
    ...apps.map((app) => ({
      key: app.id,
      title: app.id === "admin" ? "Réglages Système" : app.title,
      icon: app.icon,
      open: () => open(app.id),
      prefetch: () => prefetchApp(app.id),
    })),
    ...(pages.data?.items ?? [])
      .filter((page) => page.showInDock)
      .map((page) => ({
        key: `page-${page.slug}`,
        title: page.title,
        icon: page.icon ?? "/icons/pages.svg",
        open: () => open("pages", [page.slug]),
      })),
  ];

  const anchor = getDockIconRect("applications");
  const columns = Math.min(COLUMNS, Math.max(1, entries.length));
  const width = columns * CELL + 28;
  // Dock en bas : pile au-dessus de l'icône, flèche dessous ; Dock latéral : pile à côté, flèche sur le flanc.
  const box: CSSProperties = { width };
  const arrow: CSSProperties = {};
  let origin: string;
  if (position === "bottom" || !anchor) {
    const center = anchor ? anchor.left + anchor.width / 2 : 40;
    const left = Math.min(Math.max(8, center - width / 2), window.innerWidth - width - 8);
    box.left = left;
    box.bottom = anchor ? window.innerHeight - anchor.top + 14 : 90;
    arrow.left = center - left - 9;
    arrow.bottom = -9;
    origin = `${center - left}px 100%`;
  } else {
    const center = anchor.top + anchor.height / 2;
    const top = Math.min(Math.max(32, center - 120), window.innerHeight - 460);
    box.top = Math.max(32, top);
    if (position === "left") box.left = anchor.right + 14;
    else box.right = window.innerWidth - anchor.left + 14;
    arrow.top = center - Math.max(32, top) - 9;
    arrow[position === "left" ? "left" : "right"] = -9;
    origin = position === "left" ? "0% 50%" : "100% 50%";
  }
  const arrowClip =
    position === "bottom" || !anchor
      ? "polygon(100% 0, 100% 100%, 0 100%)"
      : position === "left"
        ? "polygon(0 0, 0 100%, 100% 100%)"
        : "polygon(0 0, 100% 0, 100% 100%)";

  useEffect(() => {
    grid.current?.querySelector<HTMLButtonElement>("button")?.focus({ preventScroll: true });
    const onPointer = (event: PointerEvent) => {
      const target = event.target as HTMLElement;
      if (!target.closest('[data-testid="dock-apps-stack"], [data-testid="dock-item-applications"]')) onClose();
    };
    window.addEventListener("pointerdown", onPointer);
    return () => window.removeEventListener("pointerdown", onPointer);
  }, [onClose]);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      onClose();
      document.querySelector<HTMLButtonElement>('[data-testid="dock-item-applications"]')?.focus();
      return;
    }
    const steps: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: columns, ArrowUp: -columns };
    if (!(event.key in steps) && event.key !== "Home" && event.key !== "End") return;
    const buttons = [...(grid.current?.querySelectorAll<HTMLButtonElement>("button") ?? [])];
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const next =
      event.key === "Home"
        ? 0
        : event.key === "End"
          ? buttons.length - 1
          : Math.min(buttons.length - 1, Math.max(0, index + steps[event.key]));
    event.preventDefault();
    buttons[next]?.focus();
  };

  return createPortal(
    <m.div
      {...preset}
      role="dialog"
      aria-label="Applications"
      data-testid="dock-apps-stack"
      data-theme={scheme}
      onKeyDown={onKeyDown}
      className="glass-strong fixed z-[9000] rounded-[16px] p-3.5 shadow-window"
      style={{ ...box, transformOrigin: origin }}
    >
      <h2 className="mb-2 px-1 text-[13px] font-semibold text-white/80">Applications</h2>
      <div
        ref={grid}
        role="list"
        className="grid overflow-y-auto overscroll-contain"
        style={{ gridTemplateColumns: `repeat(${columns}, ${CELL}px)`, maxHeight: MAX_ROWS * 100 }}
      >
        {entries.map((entry) => (
          <div role="listitem" key={entry.key}>
            <button
              type="button"
              onClick={() => {
                onClose();
                entry.open();
              }}
              onPointerEnter={entry.prefetch}
              onFocus={entry.prefetch}
              data-testid={`dock-apps-item-${entry.key}`}
              className="flex h-[100px] w-full flex-col items-center gap-1.5 rounded-[10px] px-1 pt-2 outline-none hover:bg-white/[0.08] focus-visible:bg-white/[0.12] focus-visible:ring-2 focus-visible:ring-mac-accent/70"
            >
              <img src={entry.icon} alt="" className="h-[56px] w-[56px] drop-shadow-[0_3px_5px_rgb(0_0_0/0.35)]" />
              <span className="line-clamp-2 text-center text-[11.5px] leading-tight text-white/90">{entry.title}</span>
            </button>
          </div>
        ))}
      </div>
      {/* Flèche vers l'icône du dossier dans le Dock. */}
      <span
        aria-hidden="true"
        className="glass-strong absolute h-[18px] w-[18px] rotate-45 rounded-[3px]"
        style={{ ...arrow, clipPath: arrowClip }}
      />
    </m.div>,
    document.body,
  );
}

import { useCallback, useEffect, useRef, useState, type FocusEvent, type KeyboardEvent } from "react";
import { AnimatePresence, m } from "framer-motion";
import { useMotionPreset } from "@/animations";
import { getApp, type AppId } from "@/apps/registry";
import { profile } from "@/content/profile";
import { useIsAuthenticated } from "@/store/auth";
import { useNewPublicationsStore } from "@/store/newPublications";
import { useWindowsStore, type WindowState } from "@/store/windows";
import { AppIcon } from "../AppIcon";
import { prefetchApp } from "../prefetch";
import { DockItem, DockSeparator } from "./DockItem";
import { DockMagnifyProvider, useDockMagnify } from "./useDockMagnify";
import { linkLabel, openUrl } from "@/lib/openUrl";
import { cn } from "@/components/ui";
import { useSettingsStore } from "@/store/settings";
import { dockIconPx } from "../dockGeometry";
import { HintSpot } from "../hints/HintSpot";
import { AppsStack } from "./AppsStack";

/** Ordre du Dock (Réglages = Admin, seulement une fois connecté). */
const DOCK_APPS: AppId[] = [
  "projects",
  "cv",
  "blog",
  "messages",
  "notes",
  "contact",
  "safari",
  "maps",
  "quicktime",
  "music",
  "about",
  "terminal",
];

function DockIconImage({ src }: { src: string }) {
  return (
    <img
      src={src}
      alt=""
      draggable={false}
      className="pointer-events-none block h-full w-full drop-shadow-[0_3px_5px_rgb(0_0_0/0.35)] select-none"
    />
  );
}

/** Miniature d'une fenêtre réduite : fenêtre stylisée + badge de l'app. */
function MinimizedThumb({ win }: { win: WindowState }) {
  const app = getApp(win.appId);
  return (
    <span className="relative block h-full w-full">
      <span className="absolute inset-x-[10%] top-[22%] bottom-[18%] rounded-[4px] bg-[#1e1e1e] shadow-[0_0_0_0.5px_rgb(255_255_255/0.2),0_3px_6px_rgb(0_0_0/0.4)]">
        <span className="flex h-[22%] items-center gap-[2px] rounded-t-[4px] bg-[#333] px-[3px]">
          <span className="h-[3px] w-[3px] rounded-full bg-traffic-close" />
          <span className="h-[3px] w-[3px] rounded-full bg-traffic-min" />
          <span className="h-[3px] w-[3px] rounded-full bg-traffic-max" />
        </span>
      </span>
      <AppIcon app={app} className="absolute right-[2%] bottom-[2%] h-[48%] w-[48%]" />
    </span>
  );
}

/** Écart d'un séparateur (trait + marges + espacements). */
const SEPARATOR_PX = 19;

/** Longueur disponible pour le Dock : hauteur sous la barre de menus (latéral) ou largeur de l'écran. */
function useViewportLength(vertical: boolean) {
  const read = () => (vertical ? window.innerHeight - 28 - 16 : window.innerWidth - 16);
  const [length, setLength] = useState(read);
  useEffect(() => {
    const update = () => setLength(vertical ? window.innerHeight - 28 - 16 : window.innerWidth - 16);
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, [vertical]);
  return length;
}

export function Dock() {
  // Thème v1.11 : taille, agrandissement et position du Dock.
  const dock = useSettingsStore((s) => s.settings.theme.dock);
  const position = dock.position;
  const vertical = position !== "bottom";
  const authenticated = useIsAuthenticated();
  const windows = useWindowsStore((s) => s.windows);
  const minimized = windows.filter((w) => w.minimized);
  const dockApps: AppId[] = authenticated ? [...DOCK_APPS, "admin"] : DOCK_APPS;
  // Apps ouvertes hors Dock (Connexion…) : affichées après les apps permanentes, comme sous macOS.
  const extraRunning = windows.map((w) => w.appId).filter((id) => !dockApps.includes(id) && id !== "trash");
  const viewport = useViewportLength(vertical);
  // Comme macOS, le Dock rétrécit pour tenir à l'écran (Dock latéral surtout).
  const slots = dockApps.length + extraRunning.length + minimized.length + 4; // + Applications, GitHub, LinkedIn, Corbeille
  const fitted = Math.floor((viewport - 12 - 3 * SEPARATOR_PX) / slots) - 3;
  const iconSize = Math.max(24, Math.min(dockIconPx(dock.size), fitted));
  const magnifier = useDockMagnify({
    iconSize,
    maxScale: dock.magnification ? Math.max(1, dock.magnifiedSize / dock.size) : 1,
    position,
  });
  const toolbar = useRef<HTMLDivElement | null>(null);
  const activeIndex = useRef(0);
  const appear = useMotionPreset("dockItemAppear");
  const open = useWindowsStore((s) => s.open);
  const focus = useWindowsStore((s) => s.focus);
  const newCounts = useNewPublicationsStore((s) => s.counts);
  // v1.12 (F72) : dossier « Applications » à l'extrême gauche, ouvert en pile (grille).
  const [stackOpen, setStackOpen] = useState(false);
  const closeStack = useCallback(() => setStackOpen(false), []);
  const launch = (appId: AppId) => {
    const win = windows.find((w) => w.appId === appId);
    if (win) focus(win.id);
    else open(appId);
  };

  const socialUrl = (id: "github" | "linkedin") => profile.socials.find((s) => s.id === id)?.url ?? profile.domain;

  const buttons = () => Array.from(toolbar.current?.querySelectorAll<HTMLButtonElement>("[data-dock-button]") ?? []);

  /** Tabulation itinérante (pattern ARIA « toolbar ») : un seul bouton du Dock dans l'ordre de Tab. */
  useEffect(() => {
    const list = buttons();
    const index = Math.min(activeIndex.current, list.length - 1);
    list.forEach((button, i) => (button.tabIndex = i === index ? 0 : -1));
  });

  const onFocus = (event: FocusEvent<HTMLDivElement>) => {
    const list = buttons();
    const index = list.indexOf(event.target as unknown as HTMLButtonElement);
    if (index < 0) return;
    activeIndex.current = index;
    list.forEach((button, i) => (button.tabIndex = i === index ? 0 : -1));
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const list = buttons();
    const current = list.indexOf(document.activeElement as HTMLButtonElement);
    if (current < 0) return;
    const last = list.length - 1;
    const next =
      event.key === "ArrowRight" || event.key === "ArrowDown"
        ? (current + 1) % list.length
        : event.key === "ArrowLeft" || event.key === "ArrowUp"
          ? (current - 1 + list.length) % list.length
          : event.key === "Home"
            ? 0
            : event.key === "End"
              ? last
              : null;
    if (next === null) return;
    event.preventDefault();
    list[next].focus();
  };

  return (
    <nav
      aria-label="Dock"
      data-testid="dock"
      data-position={position}
      className={cn(
        "fixed z-[7000]",
        position === "bottom" && "bottom-[6px] left-1/2 -translate-x-1/2",
        position === "left" && "top-1/2 left-[6px] -translate-y-1/2",
        position === "right" && "top-1/2 right-[6px] -translate-y-1/2",
      )}
    >
      <DockMagnifyProvider value={magnifier}>
        <div className="relative" {...magnifier.bind}>
          {/* Verre en calque séparé (pas de backdrop-filter imbriqués : les info-bulles restent nettes) ;
            il s'élargit par scaleX quand les icônes grossissent. */}
          <m.div
            aria-hidden="true"
            style={vertical ? { scaleY: magnifier.backgroundScale } : { scaleX: magnifier.backgroundScale }}
            className="glass-dock absolute inset-0 rounded-[19px] shadow-dock will-change-transform"
          />
          <div
            ref={(node) => {
              toolbar.current = node;
              magnifier.rowRef(node);
            }}
            role="toolbar"
            aria-label="Applications"
            aria-orientation={vertical ? "vertical" : "horizontal"}
            onKeyDown={onKeyDown}
            onFocus={onFocus}
            className={cn(
              "relative flex gap-[3px]",
              position === "bottom" && "items-end px-[6px] pb-[6px]",
              position === "left" && "flex-col items-start py-[6px] pl-[6px]",
              position === "right" && "flex-col items-end py-[6px] pr-[6px]",
            )}
            style={vertical ? { width: iconSize + 12 } : { height: iconSize + 12 }}
          >
            <DockItem
              registryKey="applications"
              label="Applications"
              icon={<DockIconImage src="/icons/applications.svg" />}
              onClick={() => setStackOpen((v) => !v)}
              testId="dock-item-applications"
              expanded={stackOpen}
            />
            <AnimatePresence initial={false}>
              {[...dockApps, ...extraRunning].map((appId) => {
                const app = getApp(appId);
                const running = windows.some((w) => w.appId === appId);
                return (
                  <m.div
                    key={appId}
                    {...appear}
                    className={vertical ? "flex" : "flex items-end"}
                    data-testid={appId === "admin" ? "dock-private" : undefined}
                  >
                    <DockItem
                      registryKey={appId}
                      label={appId === "admin" ? "Réglages Système" : app.title}
                      ariaLabel={running ? `${app.title} (ouverte)` : app.title}
                      icon={<DockIconImage src={app.icon} />}
                      running={running}
                      bounceOnClick={!running}
                      onClick={() => launch(appId)}
                      onIntent={() => prefetchApp(appId)}
                      testId={`dock-item-${appId}`}
                      badge={appId === "projects" || appId === "blog" ? newCounts[appId] : 0}
                      indicatorTestId={`dock-indicator-${appId}`}
                    />
                  </m.div>
                );
              })}
            </AnimatePresence>
            <DockSeparator id="apps" />
            <DockItem
              registryKey="github"
              label="GitHub"
              ariaLabel={linkLabel("GitHub", socialUrl("github"))}
              icon={<DockIconImage src="/icons/github.svg" />}
              onClick={() => openUrl(socialUrl("github"))}
              testId="dock-link-github"
            />
            <DockItem
              registryKey="linkedin"
              label="LinkedIn"
              ariaLabel={linkLabel("LinkedIn", socialUrl("linkedin"))}
              icon={<DockIconImage src="/icons/linkedin.svg" />}
              onClick={() => openUrl(socialUrl("linkedin"))}
              testId="dock-link-linkedin"
            />
            <DockSeparator id="links" />
            <AnimatePresence initial={false}>
              {minimized.map((win) => (
                <m.div key={win.id} {...appear} className={vertical ? "flex" : "flex items-end"}>
                  <DockItem
                    registryKey={`minimized-${win.id}`}
                    label={getApp(win.appId).title}
                    ariaLabel={`Restaurer ${getApp(win.appId).title}`}
                    icon={<MinimizedThumb win={win} />}
                    onClick={() => focus(win.id)}
                    testId={`dock-minimized-${win.appId}`}
                  />
                </m.div>
              ))}
            </AnimatePresence>
            <DockItem
              registryKey="trash"
              label="Corbeille"
              icon={<DockIconImage src="/icons/trash.svg" />}
              running={windows.some((w) => w.appId === "trash")}
              onClick={() => launch("trash")}
              onIntent={() => prefetchApp("trash")}
              testId="dock-trash"
            />
          </div>
        </div>
      </DockMagnifyProvider>
      <HintSpot location="dock" className="absolute -top-2.5 -right-2.5 z-10" />
      <AnimatePresence>
        {stackOpen && <AppsStack key="apps-stack" onClose={closeStack} position={position} />}
      </AnimatePresence>
    </nav>
  );
}

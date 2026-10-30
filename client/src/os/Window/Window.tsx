import { Suspense, useEffect, useLayoutEffect, useRef, useState } from "react";
import { m, useIsPresent } from "framer-motion";
import { Rnd } from "react-rnd";
import { useMotionPreset, type MinimizeTarget } from "@/animations";
import { getApp } from "@/apps/registry";
import { ErrorBoundary, LoadingState, cn } from "@/components/ui";
import {
  selectActiveWindow,
  tileBounds,
  usableArea,
  useWindowsStore,
  type TileLayout,
  type WindowState,
} from "@/store/windows";
import { useSettingsStore } from "@/store/settings";
import { MENUBAR_HEIGHT, SNAP_EDGE } from "../constants";
import { getDockIconCenter } from "../dockRegistry";
import { TrafficLights } from "./TrafficLights";
import { toggleFullscreen } from "../windowActions";
import { HintSpot } from "../hints/HintSpotImpl"; // Window est déjà un chunk différé : import direct, sans suspension au montage.
import type { HintLocation } from "@/api/v111";

/** Emplacement des indices par app (F64) : glyphe discret en haut à droite de la fenêtre. */
const HINT_LOCATION: Partial<Record<string, Exclude<HintLocation, "terminal">>> = {
  about: "about",
  cv: "cv",
  projects: "projects",
  blog: "blog",
  safari: "safari",
  music: "music",
  quicktime: "quicktime",
  arcade: "games",
  snake: "games",
  chess: "games",
  tetris: "games",
  maps: "maps",
  earth: "earth",
  skull: "skull",
  assistant: "assistant",
  notes: "notes",
};
import { ToolbarSlotContext } from "./toolbarSlot";
import { WindowTitleBar } from "./WindowTitleBar";
import { useColorScheme } from "@/store/theme";

export type DesktopArea = { width: number; height: number };
/** Place d'une fenêtre dans Mission Control (coordonnées de la zone des fenêtres). */
export type MissionRect = { x: number; y: number; scale: number };

const RESIZE_DIRECTIONS = [
  "top",
  "right",
  "bottom",
  "left",
  "topRight",
  "bottomRight",
  "bottomLeft",
  "topLeft",
] as const;
/** Poignées des 8 bords (`window-resize-<bord>`), identifiables par les tests. */
const RESIZE_HANDLES = Object.fromEntries(
  RESIZE_DIRECTIONS.map((dir) => [
    dir,
    <span
      key={dir}
      aria-hidden="true"
      className="block h-full w-full"
      data-testid={`window-resize-${dir.replace(/[A-Z]/, (c) => `-${c.toLowerCase()}`)}`}
    />,
  ]),
);

/** Placement visé par un déplacement au bord de l'écran (coordonnées client du pointeur). */
function snapLayout(clientX: number, clientY: number): TileLayout | null {
  const atLeft = clientX <= SNAP_EDGE;
  const atRight = clientX >= window.innerWidth - SNAP_EDGE;
  const atTop = clientY <= MENUBAR_HEIGHT + SNAP_EDGE;
  const atBottom = clientY >= window.innerHeight - SNAP_EDGE;
  if (atLeft) return atTop ? "top-left" : atBottom ? "bottom-left" : "left";
  if (atRight) return atTop ? "top-right" : atBottom ? "bottom-right" : "right";
  if (atTop) return "fill";
  return null;
}

function pointerOf(event: MouseEvent | TouchEvent): { x: number; y: number } | null {
  if ("touches" in event) {
    const touch = event.touches[0] ?? event.changedTouches[0];
    return touch ? { x: touch.clientX, y: touch.clientY } : null;
  }
  return { x: event.clientX, y: event.clientY };
}

export function Window({
  win,
  area,
  mission = null,
}: {
  win: WindowState;
  area: DesktopArea;
  mission?: MissionRect | null;
}) {
  const scheme = useColorScheme();
  const app = getApp(win.appId);
  const AppComponent = app.component;
  const active = useWindowsStore((s) => selectActiveWindow(s)?.id === win.id);
  const focus = useWindowsStore((s) => s.focus);
  const close = useWindowsStore((s) => s.close);
  const minimize = useWindowsStore((s) => s.minimize);
  const toggleMaximize = useWindowsStore((s) => s.toggleMaximize);
  const setBounds = useWindowsStore((s) => s.setBounds);
  const tile = useWindowsStore((s) => s.tile);
  const setSnapPreview = useWindowsStore((s) => s.setSnapPreview);
  const setMissionControl = useWindowsStore((s) => s.setMissionControl);
  const fontScale = useSettingsStore((s) => s.settings.theme.fontScale);
  // Le Dock (taille, position) change la zone utile d'une fenêtre agrandie.
  useSettingsStore((s) => s.settings.theme.dock);
  const snapTarget = useRef<TileLayout | null>(null);

  // Fenêtre en cours de fermeture (animation de sortie) : elle ne doit plus capter ni clics ni focus,
  // sinon une action faite juste après (fenêtre suivante, changement de section) tombe sur ce « fantôme ».
  const present = useIsPresent();
  const openPreset = useMotionPreset("windowOpen");
  const minimizePreset = useMotionPreset("windowMinimize");
  const maximizePreset = useMotionPreset("windowMaximize");

  const [minimizeTarget, setMinimizeTarget] = useState<MinimizeTarget>({ x: 0, y: area.height });
  const [wasMinimized, setWasMinimized] = useState(win.minimized);
  const [toolbarSlot, setToolbarSlot] = useState<HTMLElement | null>(null);
  /** Cadre avant agrandissement / restauration (animation FLIP en transform). */
  const flipFrom = useRef<{ x: number; y: number; w: number; h: number } | null>(null);

  // Focus clavier : déplacé dans la fenêtre à l'ouverture (et à la restauration depuis le Dock), rendu à
  // l'élément d'origine (icône, Dock, menu…) à la fermeture ou à la réduction.
  const sectionRef = useRef<HTMLElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const titleId = `window-title-${win.id}`;
  const restoreFocus = () => {
    const section = sectionRef.current;
    const current = document.activeElement;
    const focusLost = !current || current === document.body || (section?.contains(current) ?? true);
    if (!focusLost) return;
    const opener = openerRef.current;
    if (opener?.isConnected && !opener.closest("[inert]")) opener.focus({ preventScroll: true });
  };
  const restoreRef = useRef(restoreFocus);
  useEffect(() => {
    restoreRef.current = restoreFocus;
  });
  useEffect(() => {
    if (win.minimized) {
      restoreRef.current();
      return;
    }
    const current = document.activeElement;
    if (current instanceof HTMLElement && !sectionRef.current?.contains(current)) openerRef.current = current;
    sectionRef.current?.focus({ preventScroll: true });
  }, [win.minimized]);
  useEffect(() => () => restoreRef.current(), []);

  const usable = usableArea();
  const bounds = win.maximized
    ? { x: usable.x, y: 0, w: usable.w, h: Math.max(usable.h, Math.min(app.minSize.h, area.height)) }
    : { x: win.x, y: win.y, w: win.w, h: win.h };

  // Barre latérale translucide seulement si l'app l'affiche à cette largeur (mêmes seuils que ses @container).
  const sidebar = app.sidebar && bounds.w >= (app.sidebarBreakpoint ?? 600) ? app.sidebar : undefined;

  const animateBounds = () => {
    if (maximizePreset.durationMs > 0) flipFrom.current = { ...bounds };
  };

  useLayoutEffect(() => {
    const from = flipFrom.current;
    const element = sectionRef.current;
    flipFrom.current = null;
    if (!from || !element || !bounds.w || !bounds.h) return;
    const dx = from.x - bounds.x;
    const dy = from.y - bounds.y;
    const sx = from.w / bounds.w;
    const sy = from.h / bounds.h;
    element.animate(
      [
        { transformOrigin: "0 0", transform: `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})` },
        { transformOrigin: "0 0", transform: "none" },
      ],
      { duration: maximizePreset.durationMs, easing: maximizePreset.easing },
    );
  }, [bounds.x, bounds.y, bounds.w, bounds.h, maximizePreset]);

  const onMaximize = () => {
    animateBounds();
    toggleMaximize(win.id);
  };

  // Réduction déclenchée d'où que ce soit (feu jaune, ⌘M, menu Fenêtre) : on vise l'emplacement des
  // fenêtres réduites du Dock (à gauche de la Corbeille), sinon l'icône de l'app.
  if (win.minimized !== wasMinimized) {
    setWasMinimized(win.minimized);
    if (win.minimized) {
      const icon = getDockIconCenter("trash") ?? getDockIconCenter(win.appId);
      const centerX = bounds.x + bounds.w / 2;
      const centerY = MENUBAR_HEIGHT + bounds.y + bounds.h / 2;
      setMinimizeTarget(icon ? { x: icon.x - centerX, y: icon.y - centerY } : { x: 0, y: area.height });
    }
  }

  const onMinimize = () => minimize(win.id);

  return (
    <Rnd
      size={{ width: bounds.w, height: bounds.h }}
      position={{ x: bounds.x, y: bounds.y }}
      minWidth={Math.min(app.minSize.w, area.width || app.minSize.w)}
      minHeight={Math.min(app.minSize.h, area.height || app.minSize.h)}
      bounds="parent"
      dragHandleClassName="window-drag-handle"
      cancel=".no-drag"
      disableDragging={win.maximized || win.minimized || !!mission}
      enableResizing={!win.maximized && !win.minimized && !mission}
      resizeHandleWrapperClass="window-resize-handle"
      resizeHandleComponent={RESIZE_HANDLES}
      onDragStart={() => focus(win.id)}
      onDrag={(event) => {
        // Glisser au bord : aperçu d'accrochage (moitiés, quarts, remplir en haut).
        const pointer = pointerOf(event as MouseEvent | TouchEvent);
        const layout = pointer ? snapLayout(pointer.x, pointer.y) : null;
        snapTarget.current = layout;
        setSnapPreview(layout ? tileBounds(layout, app) : null);
      }}
      onDragStop={(_event, data) => {
        const layout = snapTarget.current;
        snapTarget.current = null;
        setSnapPreview(null);
        if (layout) {
          animateBounds();
          tile(win.id, layout);
          return;
        }
        if (data.x !== win.x || data.y !== win.y) setBounds(win.id, { x: data.x, y: data.y, tile: null });
      }}
      onResizeStart={() => focus(win.id)}
      onResizeStop={(_event, _direction, element, _delta, position) =>
        setBounds(win.id, {
          w: element.offsetWidth,
          h: element.offsetHeight,
          x: position.x,
          y: position.y,
          tile: null,
        })
      }
      style={{
        zIndex: win.z,
        // Mission Control : la boîte Rnd garde la taille de la fenêtre et couvrirait les vignettes voisines ;
        // seule la vignette (bouton [data-mission-item]) reçoit les clics.
        pointerEvents: win.minimized || !present || mission ? "none" : undefined,
      }}
    >
      <div
        className="h-full w-full"
        data-testid={mission ? `mission-window-${app.id}` : undefined}
        style={
          mission
            ? {
                transform: `translate(${mission.x - bounds.x}px, ${mission.y - bounds.y}px) scale(${mission.scale})`,
                transformOrigin: "0 0",
                transition:
                  maximizePreset.durationMs > 0 ? "transform 320ms cubic-bezier(0.2, 0.8, 0.2, 1)" : undefined,
              }
            : maximizePreset.durationMs > 0
              ? { transition: "transform 320ms cubic-bezier(0.2, 0.8, 0.2, 1)" }
              : undefined
        }
      >
        <m.section
          ref={sectionRef}
          role="dialog"
          aria-modal="false"
          aria-labelledby={titleId}
          tabIndex={-1}
          aria-hidden={win.minimized || !present || undefined}
          inert={win.minimized || !present}
          data-testid={`window-${app.id}`}
          data-theme={scheme}
          data-active={active ? "true" : "false"}
          data-minimized={win.minimized ? "true" : "false"}
          data-maximized={win.maximized ? "true" : "false"}
          initial={openPreset.initial}
          animate={win.minimized ? minimizePreset.minimized(minimizeTarget) : openPreset.animate}
          exit={openPreset.exit}
          transition={openPreset.transition}
          onPointerDownCapture={() => {
            if (!mission) focus(win.id);
          }}
          className={cn(
            "relative flex h-full w-full flex-col overflow-hidden outline-none",
            sidebar ? "bg-transparent" : "glass-window",
            active ? "shadow-window" : "shadow-window-inactive",
            win.maximized ? "rounded-none sm:rounded-b-window" : "rounded-window",
          )}
        >
          {sidebar ? (
            <div
              aria-hidden="true"
              data-testid="window-sidebar-backdrop"
              className={cn("absolute inset-y-0 left-0", active ? "mac-sidebar" : "bg-mac-elevated")}
              style={{ width: sidebar }}
            />
          ) : null}
          <WindowTitleBar
            title={app.windowTitle ?? app.title}
            titleId={titleId}
            sidebar={sidebar}
            active={active}
            unified={app.toolbar === "unified"}
            toolbarRef={setToolbarSlot}
            onDoubleClick={onMaximize}
            lights={
              <TrafficLights
                active={active}
                maximized={win.maximized}
                onClose={() => close(win.id)}
                onMinimize={onMinimize}
                onMaximize={onMaximize}
                canMaximize={app.id !== "login"}
                onTile={(choice) => {
                  animateBounds();
                  if (choice !== "fullscreen") {
                    tile(win.id, choice);
                    return;
                  }
                  if (!win.maximized) toggleMaximize(win.id);
                  void toggleFullscreen();
                }}
              />
            }
          />
          <div
            className="relative min-h-0 flex-1"
            data-window-content=""
            data-rr-block={app.replayBlocked || undefined}
          >
            {/* Taille du texte (thème) : contenu agrandi par `zoom`, cadre compensé pour remplir la fenêtre. */}
            <div
              className={fontScale !== 1 ? "window-content absolute top-0 left-0" : "contents"}
              style={
                fontScale !== 1
                  ? { width: `calc(100% / ${fontScale})`, height: `calc(100% / ${fontScale})` }
                  : undefined
              }
            >
              <ErrorBoundary>
                <Suspense fallback={<LoadingState />}>
                  <ToolbarSlotContext.Provider value={toolbarSlot}>
                    <AppComponent windowId={win.id} route={win.route} />
                  </ToolbarSlotContext.Provider>
                </Suspense>
              </ErrorBoundary>
            </div>
          </div>
          {HINT_LOCATION[app.id] && !mission && (
            <HintSpot
              location={HINT_LOCATION[app.id] as Exclude<HintLocation, "terminal">}
              placement={app.toolbar === "unified" ? "up" : "down"}
              className={cn("absolute right-3 z-30", app.toolbar === "unified" ? "bottom-2" : "top-[10px]")}
            />
          )}
          {mission && (
            <button
              type="button"
              data-mission-item=""
              style={{ pointerEvents: "auto" }}
              aria-label={`${app.windowTitle ?? app.title} — afficher cette fenêtre`}
              onClick={() => {
                setMissionControl(false);
                focus(win.id);
              }}
              className="absolute inset-0 z-50 rounded-[inherit] outline-none hover:bg-white/[0.06] focus-visible:ring-[6px] focus-visible:ring-mac-blue/80"
            />
          )}
        </m.section>
        {mission && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-full left-1/2 mt-3 -translate-x-1/2 rounded-md bg-black/55 px-2.5 py-1 whitespace-nowrap text-white"
            style={{ fontSize: `${Math.round(13 / mission.scale)}px` }}
          >
            {app.windowTitle ?? app.title}
          </span>
        )}
      </div>
    </Rnd>
  );
}

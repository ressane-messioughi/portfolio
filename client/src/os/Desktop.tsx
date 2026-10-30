import { lazy, Suspense, useEffect, type MouseEvent } from "react";
import { useAfterLoad } from "@/hooks/useAfterLoad";
import { markShellRendered } from "@/hooks/useShellRendered";
import { Wallpaper } from "@/three/Wallpaper";
import { useUiStore } from "@/store/ui";
import { selectActiveWindow, useWindowsStore } from "@/store/windows";
import { ControlCenter } from "./ControlCenter";
import { Dock } from "./Dock/Dock";
import { DesktopWidgets } from "./DesktopWidgets";
import { HintSpot } from "./hints/HintSpot";
import { DesktopIcons } from "./desktop/DesktopIcons";
import { MenuBar } from "./MenuBar/MenuBar";
import { preloadDesktopChunks } from "./panels";
import { LockScreen } from "./LockScreen";
import { Spotlight } from "./Spotlight";
import { WindowManager } from "./Window/WindowManager";
import { useGlobalShortcuts } from "./useGlobalShortcuts";
import { useNewPublicationsWatcher } from "@/store/newPublications";

/** Lien d'évitement : va à la fenêtre active, sinon à la première icône du bureau. */
function SkipLink() {
  const onClick = (event: MouseEvent<HTMLAnchorElement>) => {
    event.preventDefault();
    const active = selectActiveWindow(useWindowsStore.getState());
    const target =
      (active && document.querySelector<HTMLElement>(`[data-testid="window-${active.appId}"]`)) ??
      document.querySelector<HTMLElement>('[data-testid="desktop-icons"] button') ??
      document.getElementById("bureau");
    target?.focus();
  };
  return (
    <a
      href="#bureau"
      onClick={onClick}
      data-testid="skip-link"
      className="fixed top-1 left-1/2 z-[9999] -translate-x-1/2 -translate-y-[200%] rounded-[8px] bg-mac-accent px-3 py-1.5 text-[13px] font-semibold text-white shadow-menu outline-none focus:translate-y-0 focus-visible:ring-[3px] focus-visible:ring-white/80 motion-safe:transition-transform"
    >
      Aller au contenu principal
    </a>
  );
}

/**
 * Bureau. Ordre du DOM = ordre de tabulation : lien d'évitement, barre de menus, fenêtres, widgets et icônes
 * du bureau, Dock (l'empilement visuel est géré par les z-index).
 */
/** Observateurs abonnés aux fenêtres ouvertes : isolés ici pour que l'ouverture d'une app ne re-rende pas le bureau. */
function Watchers() {
  useNewPublicationsWatcher();
  return null;
}

/** v1.10 — easter eggs et déclencheurs secrets : chargés après l'affichage du bureau (aucun impact au premier rendu). */
const EggsManager = lazy(() => import("./eggs/EggsManager"));

export function Desktop() {
  useGlobalShortcuts();
  const brightness = useUiStore((s) => s.brightness);
  const afterLoad = useAfterLoad();
  useEffect(() => {
    if (afterLoad) preloadDesktopChunks();
  }, [afterLoad]);
  useEffect(markShellRendered, []);
  return (
    <div className="relative h-full w-full overflow-hidden" data-testid="desktop">
      <Watchers />
      {afterLoad && (
        <Suspense fallback={null}>
          <EggsManager />
        </Suspense>
      )}
      <SkipLink />
      <Wallpaper />
      <MenuBar />
      <main id="bureau" tabIndex={-1} aria-label="Bureau" className="outline-none">
        <WindowManager />
        <DesktopWidgets />
        <DesktopIcons />
        <HintSpot location="desktop" className="absolute right-6 bottom-[104px] z-[2]" />
        <HintSpot location="wallpaper" className="absolute bottom-[104px] left-6 z-[2]" />
      </main>
      <Dock />
      <Spotlight />
      <ControlCenter />
      <LockScreen />
      {/* Luminosité (Centre de contrôle) : voile noir au-dessus de tout, sans bloquer les clics. */}
      {brightness < 1 && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-[9999] bg-black"
          style={{ opacity: (1 - brightness) * 0.85 }}
        />
      )}
    </div>
  );
}

import { useEffect } from "react";
import type { AppId } from "@/apps/registry";
import { useAuthStore } from "@/store/auth";
import { useUiStore } from "@/store/ui";
import { selectActiveWindow, useWindowsStore, type TileLayout } from "@/store/windows";
import { GO_SHORTCUTS } from "./MenuBar/useMenus";
import {
  closeActiveWindow,
  minimizeActiveWindow,
  minimizeOtherWindows,
  showDesktop,
  toggleFullscreen,
} from "./windowActions";

const GO_BY_KEY = new Map<string, AppId>(
  Object.entries(GO_SHORTCUTS).map(([appId, key]) => [key.toLowerCase(), appId as AppId]),
);

/**
 * Raccourcis du bureau (⌘ sur Mac, Ctrl ailleurs) : ⌘K Spotlight, ⇧⌘L connexion/Réglages, ⌘W fermer,
 * ⌘M placer dans le Dock, ⌥⌘H masquer les autres, ⌥⌘W tout fermer, ⌃⌘F plein écran, ⇧⌘<lettre> menu Aller,
 * F11 afficher le bureau, Échap ferme Spotlight / le Centre de contrôle.
 * v1.11 : F3 ou ⌃↑ Mission Control ; ⌘` (ou ⌃`) fenêtre suivante ; ⌃⌥ + ←/→/↑/↓ moitiés, ⌃⌥F remplir,
 * ⌃⌥C centrer, ⌃⌥R revenir à la taille précédente, ⌃⌥U/I/J/K quarts (haut-gauche, haut-droite, bas-gauche, bas-droite).
 */
const TILE_KEYS: Record<string, TileLayout> = {
  ArrowLeft: "left",
  ArrowRight: "right",
  ArrowUp: "top",
  ArrowDown: "bottom",
  KeyF: "fill",
  KeyC: "center",
  KeyU: "top-left",
  KeyI: "top-right",
  KeyJ: "bottom-left",
  KeyK: "bottom-right",
};

/** Fenêtre suivante (une fenêtre par app : ⌘` parcourt toutes les fenêtres visibles, de la plus ancienne). */
function cycleWindows(backward: boolean): void {
  const state = useWindowsStore.getState();
  const visible = state.windows.filter((w) => !w.minimized).sort((a, b) => b.z - a.z);
  if (visible.length < 2) return;
  state.focus((backward ? visible[1] : visible[visible.length - 1]).id);
}

export function useGlobalShortcuts(): void {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const ui = useUiStore.getState();
      if (event.key === "Escape" && ui.panel) {
        ui.closePanel();
        return;
      }
      if (event.key === "F3" || (event.ctrlKey && !event.altKey && !event.metaKey && event.key === "ArrowUp")) {
        event.preventDefault();
        const windows = useWindowsStore.getState();
        windows.setMissionControl(!windows.missionControl);
        return;
      }
      if ((event.metaKey || event.ctrlKey) && (event.code === "Backquote" || event.key === "`")) {
        event.preventDefault();
        cycleWindows(event.shiftKey);
        return;
      }
      if (event.ctrlKey && event.altKey && !event.metaKey && (TILE_KEYS[event.code] || event.code === "KeyR")) {
        const windows = useWindowsStore.getState();
        const active = selectActiveWindow(windows);
        if (!active) return;
        event.preventDefault();
        if (event.code === "KeyR") windows.untile(active.id);
        else windows.tile(active.id, TILE_KEYS[event.code]);
        return;
      }
      if (event.key === "F11") {
        event.preventDefault();
        showDesktop();
        return;
      }
      const mod = event.metaKey || event.ctrlKey;
      if (!mod) return;
      const key = event.key.toLowerCase();
      const windows = useWindowsStore.getState();

      if (key === "k" && !event.shiftKey) {
        event.preventDefault();
        ui.togglePanel("spotlight");
      } else if (event.shiftKey && key === "l") {
        event.preventDefault();
        windows.open(useAuthStore.getState().token ? "admin" : "login");
      } else if (event.shiftKey && GO_BY_KEY.has(key)) {
        event.preventDefault();
        windows.open(GO_BY_KEY.get(key) as AppId);
      } else if (event.metaKey && event.ctrlKey && key === "f") {
        event.preventDefault();
        void toggleFullscreen();
      } else if (event.altKey && key === "w") {
        event.preventDefault();
        windows.closeAll();
      } else if (event.altKey && (key === "h" || event.code === "KeyH")) {
        event.preventDefault();
        minimizeOtherWindows();
      } else if (!event.shiftKey && !event.altKey && key === "w") {
        if (!windows.windows.some((w) => !w.minimized)) return;
        event.preventDefault();
        closeActiveWindow();
      } else if (!event.shiftKey && !event.altKey && key === "m" && event.metaKey) {
        event.preventDefault();
        minimizeActiveWindow();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
}

import { useSettingsStore } from "@/store/settings";
import type { DockPosition } from "@/api/types";

/** Taille d'icône rendue pour le réglage `theme.dock.size` (48 = Dock d'origine, 54 px rendus). */
export const dockIconPx = (size: number) => Math.round((size * 54) / 48);

/** Épaisseur du Dock (icônes + marges) pour une taille donnée. */
export const dockThickness = (size: number) => dockIconPx(size) + 12;

/** Espace réservé au Dock de chaque côté de la zone des fenêtres (lecture hors React). */
export function dockInsets(): { left: number; right: number; bottom: number } {
  const { size, position } = useSettingsStore.getState().settings.theme.dock;
  const reserve = dockThickness(size) + 18;
  return dockInsetsFor(position, reserve);
}

export function dockInsetsFor(position: DockPosition, reserve: number) {
  return {
    left: position === "left" ? reserve : 0,
    right: position === "right" ? reserve : 0,
    bottom: position === "bottom" ? reserve : 0,
  };
}

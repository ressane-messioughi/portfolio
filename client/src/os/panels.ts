import { preloadable } from "@/lib/preloadable";
import { WindowChunk } from "./Window/windowChunk";

// Panneaux de la barre de menus en chunks séparés, préchargés au repos : ouverture instantanée au clic.
export const SpotlightPanel = preloadable(async () => (await import("./SpotlightPanel")).default);
export const ControlCenterPanel = preloadable(async () => (await import("./ControlCenterPanel")).default);

/** Bureau chargé et fil principal libre : fenêtre et panneaux préchargés (petits chunks, sans effet visible). */
export function preloadDesktopChunks(): void {
  void WindowChunk.preload();
  void SpotlightPanel.preload();
  void ControlCenterPanel.preload();
}

import { getApp, type AppId } from "@/apps/registry";
import { WindowChunk } from "./Window/windowChunk";

/**
 * Intention d'ouvrir une app (survol, focus, appui) : son chunk et celui de la fenêtre sont demandés tout de suite,
 * pour que l'animation d'ouverture démarre au clic sans attendre le réseau. Sans effet si déjà chargés.
 */
export function prefetchApp(appId: AppId, { window = true }: { window?: boolean } = {}): void {
  void getApp(appId).preload?.();
  if (window) void WindowChunk.preload();
}

/** Props à poser sur une icône qui ouvre `appId`. */
export function prefetchProps(appId: AppId | null, options?: { window?: boolean }) {
  if (!appId) return {};
  const intent = () => prefetchApp(appId, options);
  return { onPointerEnter: intent, onFocus: intent, onPointerDown: intent };
}

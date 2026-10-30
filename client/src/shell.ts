import { useSyncExternalStore } from "react";
import { getApp } from "@/apps/registry";
import { preloadable } from "@/lib/preloadable";
import { computeDeviceClass } from "@/mobile/useDeviceClass";
import { parseHash } from "@/os/hashSync";

// Bureau et accueil mobile en chunks séparés : chaque appareil ne télécharge que son interface.
export const Desktop = preloadable(async () => (await import("@/os/Desktop")).Desktop);
export const MobileHome = preloadable(async () => (await import("@/mobile/MobileHome")).MobileHome);

/**
 * Démarrage : interface de l'appareil et app du lien profond (#/projets…) chargées en parallèle dès l'exécution
 * du JS principal (déjà préchargées par public/hints.js en production). L'interface est montée quand tout est
 * là, rendue directement et non sous Suspense : React 19 retarde d'environ 300 ms un contenu révélé après un
 * fallback, ce qui repoussait l'image LCP. Le reste de l'app (bannière, toasts) s'affiche sans attendre.
 */
let ready = false;
const listeners = new Set<() => void>();

async function warmUp(): Promise<void> {
  const deepLink = parseHash(window.location.hash);
  try {
    await Promise.all([
      (computeDeviceClass() === "desktop" ? Desktop : MobileHome).preload(),
      deepLink ? getApp(deepLink.appId).preload?.() : undefined,
      deepLink && computeDeviceClass() !== "desktop" ? import("@/mobile/AppScreen") : undefined,
    ]);
  } catch {
    // Chunk indisponible : Suspense et ErrorBoundary prennent le relais au rendu.
  }
  ready = true;
  listeners.forEach((listener) => listener());
}
void warmUp();

export function useShellReady(): boolean {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => ready,
  );
}

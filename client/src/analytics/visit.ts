import { startVisit } from "@/api/visits";
import type { VisitLayout } from "@/api/types";
import { buildUrl } from "@/lib/api";
import { useAuthStore } from "@/store/auth";
import { publicPath } from "./routes";

/**
 * Mesure d'audience (API v1.10 §6 undecies) : une visite par chargement de page, envoyée après l'affichage,
 * puis sa durée à la fin (sendBeacon). Aucun cookie ; rien d'envoyé pour un navigateur automatisé ou l'admin.
 * L'identifiant de visite reste en mémoire (jamais stocké).
 */
let visitId: string | null = null;
let started = false;
const listeners = new Set<() => void>();

export const getVisitId = (): string | null => visitId;

/** Abonnement à l'id de session (useSyncExternalStore) : page Confidentialité, parcours, replay. */
export function subscribeVisitId(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Chemin d'entrée : route hash du client réduite au premier segment ; route inconnue ou privée → "/" (R-04). */
function entryPath(): string {
  return publicPath(window.location.hash.replace(/^#\/?/, "").split(/[/?#]/)[0]);
}

export async function trackVisit(layout: VisitLayout): Promise<void> {
  if (started || navigator.webdriver || useAuthStore.getState().token !== null) return;
  started = true;
  const startedAt = Date.now();
  try {
    visitId = await startVisit({
      path: entryPath(),
      referrer: document.referrer || null,
      layout,
      lang: navigator.language ? navigator.language.slice(0, 35) : null,
    });
  } catch {
    return;
  }
  if (!visitId) return;
  const id = visitId;
  for (const listener of listeners) listener();
  const end = () => {
    const durationSec = Math.min(86400, Math.max(0, Math.round((Date.now() - startedAt) / 1000)));
    const blob = new Blob([JSON.stringify({ durationSec })], { type: "application/json" });
    navigator.sendBeacon?.(buildUrl(`/api/visits/${encodeURIComponent(id)}/end`), blob);
  };
  window.addEventListener("pagehide", end);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") end();
  });
}

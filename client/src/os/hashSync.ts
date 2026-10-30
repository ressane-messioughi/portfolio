import { useEffect } from "react";
import { findAppByHashSlug, getApp, type AppId } from "@/apps/registry";
import { buildUrl } from "@/lib/api";
import { selectActiveWindow, useWindowsStore } from "@/store/windows";

export type HashTarget = { appId: AppId; route: string[] };

/** "#/blog/mon-article" → { appId: "blog", route: ["mon-article"] }. */
export function parseHash(hash: string): HashTarget | null {
  const parts = hash
    .replace(/^#\/?/, "")
    .split("/")
    .filter(Boolean)
    .map((part) => {
      try {
        return decodeURIComponent(part);
      } catch {
        return part;
      }
    });
  if (parts.length === 0) return null;
  const app = findAppByHashSlug(parts[0]);
  return app ? { appId: app.id, route: parts.slice(1) } : null;
}

export function buildHash(appId: AppId, route: string[]): string {
  return `#/${[getApp(appId).hashSlug, ...route].map(encodeURIComponent).join("/")}`;
}

function openFromLocation(): void {
  const target = parseHash(window.location.hash);
  if (target) useWindowsStore.getState().open(target.appId, target.route);
}

/**
 * Lien profond à l'ouverture (#/projets…) : chunk de l'app et données de sa page d'accueil demandés tout de suite,
 * en parallèle du chunk de l'écran d'accueil, au lieu d'attendre le rendu de la fenêtre (LCP mobile).
 */
function warmUp(target: HashTarget | null): void {
  if (!target) return;
  const app = getApp(target.appId);
  void app.preload?.();
  if (!app.prefetch || target.route.length > 0) return;
  const link = document.createElement("link");
  link.rel = "preload";
  link.as = "fetch";
  link.crossOrigin = "anonymous";
  link.href = buildUrl(app.prefetch);
  document.head.append(link);
}

/** Synchronise l'app au premier plan ⇄ hash de l'URL (lien partageable, bouton précédent). */
export function useHashSync(): void {
  useEffect(() => {
    warmUp(parseHash(window.location.hash));
    openFromLocation();
    window.addEventListener("hashchange", openFromLocation);

    let lastHash = window.location.hash;
    const unsubscribe = useWindowsStore.subscribe((state) => {
      const active = selectActiveWindow(state);
      // L'écran de connexion n'écrase pas le lien demandé (ex. #/admin).
      if (active?.appId === "login") return;
      const next = active ? buildHash(active.appId, active.route) : "";
      if (next === lastHash) return;
      lastHash = next;
      const url = `${window.location.pathname}${window.location.search}${next}`;
      window.history.replaceState(null, "", url);
    });

    return () => {
      window.removeEventListener("hashchange", openFromLocation);
      unsubscribe();
    };
  }, []);
}

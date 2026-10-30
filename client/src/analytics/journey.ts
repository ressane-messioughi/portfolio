import type { BrowserCheck, JourneyEvent } from "@/api/types";
import { getApp } from "@/apps/registry";
import { apiFetch, buildUrl } from "@/lib/api";
import { useAuthStore } from "@/store/auth";
import { selectActiveWindow, useWindowsStore } from "@/store/windows";
import { publicPath } from "./routes";

/**
 * Parcours (API v1.10 §6 duodecies) : pages, apps ouvertes / fermées et sites Safari, reliés à l'id de visite (en
 * mémoire). Envoi groupé toutes les 15 s et à `pagehide` (sendBeacon) ; arrêt à la connexion admin. Jamais de contenu
 * de site tiers ; l'URL Safari est réduite à https + hôte + chemin.
 */
type OutgoingEvent = Exclude<JourneyEvent, { type: "command" }>;

const FLUSH_MS = 15_000;
const MAX_BATCH = 50;
/** Plafond serveur : 500 événements par session ; au-delà, rien n'est envoyé. */
const MAX_TOTAL = 500;
const APP_ID = /^[a-z][a-z0-9-]{0,30}$/;

let visitId: string | null = null;
let queue: OutgoingEvent[] = [];
let sent = 0;
let timer: number | null = null;
const cleanups: (() => void)[] = [];

const now = () => new Date().toISOString();

function push(event: OutgoingEvent): void {
  if (!visitId || sent + queue.length >= MAX_TOTAL) return;
  queue.push(event);
  if (queue.length >= MAX_BATCH) void flush();
}

function takeBatch(): OutgoingEvent[] {
  const batch = queue.slice(0, MAX_BATCH);
  queue = queue.slice(batch.length);
  sent += batch.length;
  return batch;
}

async function flush(): Promise<void> {
  if (!visitId || queue.length === 0) return;
  const id = visitId;
  const events = takeBatch();
  try {
    await apiFetch<void>(`/api/visits/${encodeURIComponent(id)}/events`, {
      method: "POST",
      auth: false,
      keepalive: true,
      body: { events },
    });
  } catch {
    // Parcours facultatif : erreur réseau ou 429 ignorées (pas de nouvel essai).
  }
}

function beacon(): void {
  if (!visitId) return;
  const url = buildUrl(`/api/visits/${encodeURIComponent(visitId)}/events`);
  while (queue.length > 0) {
    const blob = new Blob([JSON.stringify({ events: takeBatch() })], { type: "application/json" });
    navigator.sendBeacon?.(url, blob);
  }
}

/** Chemin de page (R-04) de la fenêtre active : "/" (bureau, ou route hors liste blanche) ou "#/slug[/segment]". */
function currentPath(): string {
  const active = selectActiveWindow(useWindowsStore.getState());
  return active ? publicPath(getApp(active.appId).hashSlug, active.route[0]) : "/";
}

/** Résultat de /api/browser/check : appelé par Safari (WebPage). Sans visite en cours, rien n'est retenu. */
export function recordSafariVisit(check: BrowserCheck): void {
  if (!visitId) return;
  let url: URL;
  try {
    url = new URL(check.finalUrl || check.url);
  } catch {
    return;
  }
  if (url.protocol !== "https:") return;
  const host = url.hostname.toLowerCase();
  push({
    type: "safari",
    at: now(),
    url: `https://${host}${url.pathname.slice(0, 300)}`,
    host,
    title: check.title ? check.title.slice(0, 120) : null,
    embeddable: check.embeddable,
    reason: check.reason,
  });
}

export function stopJourney(): void {
  if (timer !== null) window.clearInterval(timer);
  timer = null;
  for (const cleanup of cleanups.splice(0)) cleanup();
  queue = [];
  visitId = null;
}

export function startJourney(id: string): void {
  if (visitId || useAuthStore.getState().token !== null) return;
  visitId = id;
  let lastPath = currentPath();
  push({ type: "page", at: now(), path: lastPath });
  let openApps = new Set(useWindowsStore.getState().windows.map((w) => w.appId));
  for (const appId of openApps) if (APP_ID.test(appId)) push({ type: "app", at: now(), appId, action: "open" });

  cleanups.push(
    useWindowsStore.subscribe((state) => {
      const next = new Set(state.windows.map((w) => w.appId));
      for (const appId of next) {
        if (!openApps.has(appId) && APP_ID.test(appId)) push({ type: "app", at: now(), appId, action: "open" });
      }
      for (const appId of openApps) {
        if (!next.has(appId) && APP_ID.test(appId)) push({ type: "app", at: now(), appId, action: "close" });
      }
      openApps = next;
      const path = currentPath();
      if (path !== lastPath) push({ type: "page", at: now(), path });
      lastPath = path;
    }),
    // Connexion admin : arrêt immédiat, file vidée sans envoi.
    useAuthStore.subscribe((state) => {
      if (state.token !== null) stopJourney();
    }),
  );
  const onHide = () => beacon();
  const onVisibility = () => {
    if (document.visibilityState === "hidden") beacon();
  };
  window.addEventListener("pagehide", onHide);
  document.addEventListener("visibilitychange", onVisibility);
  cleanups.push(
    () => window.removeEventListener("pagehide", onHide),
    () => document.removeEventListener("visibilitychange", onVisibility),
  );
  timer = window.setInterval(() => void flush(), FLUSH_MS);
}

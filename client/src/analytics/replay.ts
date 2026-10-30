import { ApiError, apiFetch, buildUrl } from "@/lib/api";
import { useAuthStore } from "@/store/auth";
import { scrubAddress, setReplayListener } from "./replayEvents";

/**
 * Replay de session (API v1.10 §6 duodecies) : rrweb `record` chargé en différé, options de masquage obligatoires,
 * envoi en chunks gzip toutes les 15 s et à `pagehide`. Sans `CompressionStream`, pas de replay. Arrêt : 30 min après
 * le premier chunk, `409 REPLAY_LIMIT_REACHED`, connexion admin, onglet masqué plus de 5 min.
 */
const FLUSH_MS = 15_000;
const MAX_DURATION_MS = 30 * 60_000;
const HIDDEN_LIMIT_MS = 5 * 60_000;
const MAX_CHUNK_BYTES = 250 * 1024;
const MAX_EVENTS = 5000;
const MAX_SEQ = 9999;

let buffer: unknown[] = [];
let seq = 0;
let sessionId: string | null = null;
let firstChunkAt: number | null = null;
let stopRecording: (() => void) | undefined;
let flushTimer: number | null = null;
let hiddenTimer: number | null = null;
let sending = false;
const cleanups: (() => void)[] = [];

async function gzip(json: string): Promise<Blob> {
  const stream = new Blob([json]).stream().pipeThrough(new CompressionStream("gzip"));
  const compressed = await new Response(stream).blob();
  return new Blob([compressed], { type: "application/octet-stream" });
}

/** Découpe un lot en chunks ≤ 250 Ko compressés et ≤ 5000 événements (limites serveur 256 Ko / 5000). */
async function pack(events: unknown[]): Promise<Blob[]> {
  if (events.length === 0) return [];
  if (events.length > MAX_EVENTS) {
    return [...(await pack(events.slice(0, MAX_EVENTS))), ...(await pack(events.slice(MAX_EVENTS)))];
  }
  const blob = await gzip(JSON.stringify(events));
  if (blob.size <= MAX_CHUNK_BYTES) return [blob];
  if (events.length === 1) return []; // Événement isolé trop lourd : abandonné.
  const half = Math.ceil(events.length / 2);
  return [...(await pack(events.slice(0, half))), ...(await pack(events.slice(half)))];
}

const chunkPath = (id: string) => `/api/replays/${encodeURIComponent(id)}/chunks`;

async function flush(useBeacon = false): Promise<void> {
  if (!sessionId || sending || buffer.length === 0) return;
  const id = sessionId;
  const events = buffer;
  buffer = [];
  sending = true;
  try {
    for (const blob of await pack(events)) {
      if (seq > MAX_SEQ) return stopReplay();
      const current = seq++;
      firstChunkAt ??= Date.now();
      if (useBeacon && navigator.sendBeacon) {
        navigator.sendBeacon(buildUrl(chunkPath(id), { seq: current }), blob);
        continue;
      }
      await apiFetch<void>(chunkPath(id), {
        method: "POST",
        auth: false,
        keepalive: blob.size < 60_000,
        query: { seq: current },
        body: blob,
      });
    }
  } catch (err) {
    if (err instanceof ApiError && err.status === 409) stopReplay();
    // Autres erreurs (réseau, 429, 413) : chunk perdu, l'enregistrement continue.
  } finally {
    sending = false;
  }
  if (firstChunkAt !== null && Date.now() - firstChunkAt >= MAX_DURATION_MS) stopReplay();
}

/** R-30 : champ secret (mot de passe, même affiché en clair via `data-sensitive`, code à usage unique, carte). */
const SENSITIVE_AUTOCOMPLETE = /(^|\s)(current-password|new-password|one-time-code|cc-[a-z-]+)(\s|$)/;

const ADDRESS_SELECTOR = '[data-replay-url], [data-testid="safari-address"]';

function isSensitive(element: HTMLElement): boolean {
  if (element.closest("[data-sensitive]")) return true;
  if (element instanceof HTMLInputElement && element.type === "password") return true;
  if (element.hasAttribute("data-rr-is-password")) return true;
  return SENSITIVE_AUTOCOMPLETE.test((element.getAttribute("autocomplete") ?? "").toLowerCase());
}

export function stopReplay(): void {
  stopRecording?.();
  stopRecording = undefined;
  if (flushTimer !== null) window.clearInterval(flushTimer);
  if (hiddenTimer !== null) window.clearTimeout(hiddenTimer);
  flushTimer = hiddenTimer = null;
  for (const cleanup of cleanups.splice(0)) cleanup();
  setReplayListener(null);
  buffer = [];
  sessionId = null;
}

export async function startReplay(id: string): Promise<void> {
  if (sessionId || typeof CompressionStream === "undefined" || useAuthStore.getState().token !== null) return;
  sessionId = id;
  const { record } = await import("rrweb");
  if (sessionId !== id) return; // Arrêté pendant le chargement (connexion admin).
  stopRecording = record({
    emit: (event) => {
      buffer.push(event);
    },
    // v1.11 « tout voir » : saisies visibles, mots de passe toujours masqués ; blocages conservés.
    // R-30 : rrweb n'appelle `maskInputFn` que pour les champs ciblés ; on les cible tous et `maskInputFn` ne masque
    // que les secrets (mots de passe, `autocomplete` sensibles, `data-sensitive`), le reste restant visible.
    maskAllInputs: false,
    maskInputOptions: {
      password: true,
      text: true,
      search: true,
      email: true,
      url: true,
      tel: true,
      number: true,
      textarea: true,
      select: true,
    },
    maskInputFn: (text, element) => {
      if (isSensitive(element)) return "*".repeat(text.length);
      // Barre d'adresse Safari : identifiants et paramètres secrets retirés (R-29).
      return element.closest(ADDRESS_SELECTOR) ? scrubAddress(text) : text;
    },
    // Texte affiché de l'adresse Safari (hors édition) : même filtre R-29 que le champ.
    maskTextSelector: "[data-replay-url-text]",
    maskTextFn: (text) => scrubAddress(text),
    blockSelector: "[data-rr-block]",
    recordCanvas: false,
    recordCrossOriginIframes: false,
    collectFonts: false,
    inlineImages: false,
    // Pas de `input: "last"` : rrweb n'écouterait que `change`, et la saisie du champ encore focalisé serait perdue.
    sampling: { mousemove: 50, scroll: 150 },
  });

  setReplayListener((tag, payload) => record.addCustomEvent(tag, payload));
  const onHide = () => void flush(true);
  const onVisibility = () => {
    if (document.visibilityState === "hidden") {
      void flush(true);
      hiddenTimer = window.setTimeout(stopReplay, HIDDEN_LIMIT_MS);
    } else if (hiddenTimer !== null) {
      window.clearTimeout(hiddenTimer);
      hiddenTimer = null;
    }
  };
  window.addEventListener("pagehide", onHide);
  document.addEventListener("visibilitychange", onVisibility);
  cleanups.push(
    () => window.removeEventListener("pagehide", onHide),
    () => document.removeEventListener("visibilitychange", onVisibility),
    useAuthStore.subscribe((state) => {
      if (state.token !== null) stopReplay();
    }),
  );
  flushTimer = window.setInterval(() => void flush(), FLUSH_MS);
}

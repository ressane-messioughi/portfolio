/**
 * Événements personnalisés du replay (API v1.11 §6 duodecies) : `wallpaper` (fond affiché) et `frame` (iframe Safari
 * affichée). Module léger, importé statiquement par le fond et Safari ; rrweb (replay.ts) s'y abonne une fois chargé.
 */
export type WallpaperReplayEvent = { mode: "scene" | "image" | "video"; url: string | null; scene: string | null };
export type FrameReplayEvent = { url: string; title: string | null };
type Listener = (tag: "wallpaper" | "frame", payload: WallpaperReplayEvent | FrameReplayEvent) => void;

let lastWallpaper: WallpaperReplayEvent | null = null;
let listener: Listener | null = null;

/** Chemin du site seulement (`/uploads/…`, `/assets/…`) : jamais d'URL externe dans le fond rejoué. */
function sitePath(url: string | null): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url, window.location.origin);
    if (parsed.origin !== window.location.origin) return null;
    return /^\/(uploads|assets)\//.test(parsed.pathname) ? parsed.pathname : null;
  } catch {
    return null;
  }
}

export function emitWallpaper(mode: WallpaperReplayEvent["mode"], url: string | null, scene: string | null): void {
  const event = { mode, url: sitePath(url), scene: mode === "scene" ? scene : null };
  if (lastWallpaper && JSON.stringify(lastWallpaper) === JSON.stringify(event)) return;
  lastWallpaper = event;
  listener?.("wallpaper", event);
}

/** R-29 : paramètre secret (nom contenant token, code, password, session, key, auth, secret, sig ou jwt, insensible à la casse). */
const SECRET_PARAM = /token|code|password|session|key|auth|secret|sig|jwt/i;

function scrubParams(raw: string, prefix: string): string {
  if (!raw.includes("=")) return raw;
  const params = new URLSearchParams(raw.slice(prefix.length));
  for (const name of [...new Set(params.keys())]) {
    if (SECRET_PARAM.test(name)) params.set(name, "[masqué]");
  }
  return `${prefix}${params.toString()}`;
}

/**
 * R-29 appliqué au texte libre de la barre d'adresse Safari (URL partielle ou recherche) :
 * identifiants `user:pass@` retirés, valeurs des paramètres secrets (query, fragment, `;`) masquées.
 */
export function scrubAddress(text: string): string {
  return text
    .replace(/^(\s*(?:[a-z][a-z0-9+.-]*:\/\/)?)[^\s/?#@]+@/i, "$1")
    .replace(/([?&#;])([^=&#;\s]+)=([^&#;\s]*)/g, (all, sep: string, name: string) =>
      SECRET_PARAM.test(name) ? `${sep}${name}=[masqué]` : all,
    );
}

/** URL complète sans identifiants (≤ 2000), paramètres secrets masqués (query et fragment `k=v`), titre ≤ 200. */
export function emitFrame(url: string, title: string | null): void {
  if (!listener) return;
  const clean = scrubUrl(url);
  if (clean) listener("frame", { url: clean.slice(0, 2000), title: title ? title.slice(0, 200) : null });
}

/** R-29 sur une URL absolue : identifiants retirés, paramètres secrets masqués ; `null` si l'URL est invalide. */
export function scrubUrl(url: string): string | null {
  try {
    const parsed = new URL(url);
    parsed.username = "";
    parsed.password = "";
    if (parsed.search) parsed.search = scrubParams(parsed.search, "?");
    if (parsed.hash) parsed.hash = scrubParams(parsed.hash, "#");
    return parsed.href;
  } catch {
    return null;
  }
}

/** Abonnement du replay : reçoit aussitôt le fond courant. */
export function setReplayListener(next: Listener | null): void {
  listener = next;
  if (next && lastWallpaper) next("wallpaper", lastWallpaper);
}

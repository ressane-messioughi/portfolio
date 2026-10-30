/**
 * Dernier fond d'écran affiché, mémorisé pour la coquille d'index.html (public/shell.js) : au chargement suivant,
 * la page montre CE fond dès le premier pixel (aperçu flou LQIP, puis l'image en cache), jamais un fond par défaut.
 * Une clé par interface : le bureau et l'accueil mobile n'affichent pas la même variante d'image.
 */
export type ShellVariant = "desktop" | "mobile";
export type ShellWallpaper = { kind: "image"; src: string; lqip?: string; color?: string } | { kind: "scene" };

const key = (variant: ShellVariant) => `wallpaper_shell_${variant}`;
const SAFE_URL = /^(\/(?!\/)|https:\/\/)[^"'()\\\s]+$/;

export function readShellWallpaper(variant: ShellVariant): ShellWallpaper | null {
  try {
    const value: unknown = JSON.parse(window.localStorage.getItem(key(variant)) ?? "null");
    if (typeof value !== "object" || value === null) return null;
    const record = value as Record<string, unknown>;
    if (record.kind === "scene") return { kind: "scene" };
    if (record.kind === "image" && typeof record.src === "string" && SAFE_URL.test(record.src)) {
      return { kind: "image", src: record.src };
    }
  } catch {
    // Stockage indisponible ou valeur corrompue : pas de coquille personnalisée.
  }
  return null;
}

function write(variant: ShellVariant, value: ShellWallpaper): void {
  try {
    window.localStorage.setItem(key(variant), JSON.stringify(value));
  } catch {
    // Quota ou navigation privée : la coquille restera noire, sans conséquence.
  }
}

/** URL relative si l'image est servie par le site (la coquille ne charge que des URL sûres). */
function shellUrl(src: string): string | null {
  try {
    const url = new URL(src, window.location.href);
    const value = url.origin === window.location.origin ? `${url.pathname}${url.search}` : url.href;
    return SAFE_URL.test(value) ? value : null;
  } catch {
    return null;
  }
}

/** Aperçu flou (~1 Ko) et couleur moyenne, calculés au repos à partir de l'image déjà décodée. */
function preview(image: HTMLImageElement): { lqip?: string; color?: string } {
  try {
    const width = 32;
    const height = Math.max(1, Math.round((width * image.naturalHeight) / Math.max(1, image.naturalWidth)));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) return {};
    context.drawImage(image, 0, 0, width, height);
    const { data } = context.getImageData(0, 0, width, height);
    let r = 0;
    let g = 0;
    let b = 0;
    for (let i = 0; i < data.length; i += 4) {
      r += data[i];
      g += data[i + 1];
      b += data[i + 2];
    }
    const count = data.length / 4;
    const hex = (n: number) =>
      Math.round(n / count)
        .toString(16)
        .padStart(2, "0");
    const lqip = canvas.toDataURL("image/jpeg", 0.5);
    return { color: `#${hex(r)}${hex(g)}${hex(b)}`, ...(lqip.length <= 2048 ? { lqip } : {}) };
  } catch {
    return {}; // image d'une autre origine sans CORS : canvas « teinté », on garde l'URL seule
  }
}

const idle = (task: () => void) => {
  if (typeof window.requestIdleCallback === "function") window.requestIdleCallback(task, { timeout: 2000 });
  else setTimeout(task, 300);
};

/** À appeler quand l'image de fond est affichée. */
export function rememberImageWallpaper(variant: ShellVariant, image: HTMLImageElement): void {
  const src = shellUrl(image.currentSrc || image.src);
  if (!src) return;
  idle(() => write(variant, { kind: "image", src, ...preview(image) }));
}

/** Fond vidéo : la coquille montre son poster (sans aperçu flou). */
export function rememberUrlWallpaper(variant: ShellVariant, src: string): void {
  const url = shellUrl(src);
  if (url) write(variant, { kind: "image", src: url });
}

/** Scène animée ou fond statique : la coquille reprend le dégradé de three/StaticWallpaper.tsx. */
export function rememberSceneWallpaper(variant: ShellVariant): void {
  write(variant, { kind: "scene" });
}

/** Retire la coquille d'index.html une fois le vrai fond peint par React (deux images plus tard). */
export function releaseShell(): void {
  requestAnimationFrame(() => requestAnimationFrame(() => document.getElementById("app-shell")?.remove()));
}

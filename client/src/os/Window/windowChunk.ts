import { preloadable } from "@/lib/preloadable";

/** Fenêtre (react-rnd) en chunk séparé, préchargée au repos et au survol d'une icône : le clic n'attend pas. */
export const WindowChunk = preloadable(async () => (await import("./Window")).Window);

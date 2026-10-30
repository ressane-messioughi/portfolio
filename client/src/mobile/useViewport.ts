import { useSyncExternalStore } from "react";

export type Viewport = { width: number; height: number };

let cached: Viewport = { width: 390, height: 844 };

function read(): Viewport {
  const width = window.innerWidth;
  const height = window.innerHeight;
  if (width !== cached.width || height !== cached.height) cached = { width, height };
  return cached;
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener("resize", onChange);
  return () => window.removeEventListener("resize", onChange);
}

/** Taille de la fenêtre (objet stable tant qu'elle ne change pas). */
export function useViewport(): Viewport {
  return useSyncExternalStore(subscribe, read, () => cached);
}

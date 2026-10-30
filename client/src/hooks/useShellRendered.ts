import { useEffect, useState, useSyncExternalStore } from "react";

let rendered = false;
const listeners = new Set<() => void>();

/** Appelé par le bureau ou l'accueil iOS une fois montés (après leur premier commit). */
export function markShellRendered(): void {
  if (rendered) return;
  rendered = true;
  listeners.forEach((listener) => listener());
}

/** Vrai dès que l'interface (bureau ou accueil iOS) est réellement affichée. */
export function useShellRendered(): boolean {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => rendered,
    () => false,
  );
}

/** Vrai au premier temps mort qui suit le montage du composant (requêtes décoratives après le rendu, Q35). */
export function useIdleAfterMount(): boolean {
  const [idle, setIdle] = useState(false);
  useEffect(() => {
    if (typeof window.requestIdleCallback === "function") {
      const id = window.requestIdleCallback(() => setIdle(true), { timeout: 2000 });
      return () => window.cancelIdleCallback(id);
    }
    const id = window.setTimeout(() => setIdle(true), 200);
    return () => window.clearTimeout(id);
  }, []);
  return idle;
}

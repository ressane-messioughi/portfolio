import { useSyncExternalStore } from "react";

let done = false;
const listeners = new Set<() => void>();

function settle(): void {
  if (done) return;
  done = true;
  listeners.forEach((listener) => listener());
}

/** Après l'événement `load` puis un temps mort : les ressources décoratives ne concurrencent plus l'image LCP. */
function schedule(): void {
  const idle = () => {
    if (typeof window.requestIdleCallback === "function") window.requestIdleCallback(settle, { timeout: 1500 });
    else setTimeout(settle, 200);
  };
  if (document.readyState === "complete") idle();
  else window.addEventListener("load", idle, { once: true });
}
if (typeof window !== "undefined") schedule();

/** Vrai une fois la page chargée (et le fil principal libre), définitivement. */
export function useAfterLoad(): boolean {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => done,
    () => false,
  );
}

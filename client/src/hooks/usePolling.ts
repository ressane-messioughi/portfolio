import { useEffect, useRef } from "react";

/**
 * Appelle `task` toutes les `intervalMs` tant que `enabled` est vrai et que l'onglet est visible.
 * Une seule exécution en vol à la fois (pas de chevauchement) ; reprise immédiate au retour sur l'onglet.
 * `intervalMs = null` : pas de répétition (seulement l'appel initial si `immediate`).
 */
export function usePolling(
  task: (signal: AbortSignal) => Promise<void>,
  intervalMs: number | null,
  { enabled = true, immediate = true }: { enabled?: boolean; immediate?: boolean } = {},
): void {
  const taskRef = useRef(task);
  useEffect(() => {
    taskRef.current = task;
  });

  useEffect(() => {
    if (!enabled) return;
    let timer: number | undefined;
    let inFlight = false;
    let stopped = false;
    const controller = new AbortController();

    const schedule = () => {
      window.clearTimeout(timer);
      if (stopped || intervalMs === null || document.hidden) return;
      timer = window.setTimeout(run, intervalMs);
    };

    const run = async () => {
      if (stopped || inFlight || document.hidden) return;
      inFlight = true;
      try {
        await taskRef.current(controller.signal);
      } catch {
        // Les erreurs sont gérées par la tâche ; on continue à interroger.
      } finally {
        inFlight = false;
        schedule();
      }
    };

    const onVisibility = () => {
      if (document.hidden) window.clearTimeout(timer);
      else void run();
    };

    document.addEventListener("visibilitychange", onVisibility);
    if (immediate) void run();
    else schedule();
    return () => {
      stopped = true;
      controller.abort();
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [enabled, immediate, intervalMs]);
}

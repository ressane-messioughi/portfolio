import { useEffect, useEffectEvent } from "react";
import { selectActiveWindow, useWindowsStore } from "@/store/windows";

/**
 * Appelle `onPause` quand le jeu perd le focus : onglet masqué, navigateur en arrière-plan, ou fenêtre du jeu
 * qui n'est plus au premier plan sur le bureau (autre fenêtre activée, réduction dans le Dock).
 */
export function useAutoPause(windowId: string, onPause: () => void): void {
  const pause = useEffectEvent(onPause);
  useEffect(() => {
    const onVisibility = () => {
      if (document.hidden) pause();
    };
    const onBlur = () => pause();
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("blur", onBlur);
    const unsubscribe = useWindowsStore.subscribe((state, previous) => {
      if (!state.windows.some((w) => w.id === windowId)) return;
      const wasActive = selectActiveWindow(previous)?.id === windowId;
      if (wasActive && selectActiveWindow(state)?.id !== windowId) pause();
    });
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("blur", onBlur);
      unsubscribe();
    };
  }, [windowId]);
}

// Actions système partagées par la barre de menus, les raccourcis clavier, Spotlight et le Centre de contrôle.
import { useSyncExternalStore } from "react";
import { selectActiveWindow, useWindowsStore } from "@/store/windows";

const windows = () => useWindowsStore.getState();

export function closeActiveWindow(): void {
  const active = selectActiveWindow(windows());
  if (active) windows().close(active.id);
}

export function minimizeActiveWindow(): void {
  const active = selectActiveWindow(windows());
  if (active) windows().minimize(active.id);
}

export function toggleMaximizeActiveWindow(): void {
  const active = selectActiveWindow(windows());
  if (active) windows().toggleMaximize(active.id);
}

/** « Masquer les autres » : réduit toutes les fenêtres sauf l'active. */
export function minimizeOtherWindows(): void {
  const state = windows();
  const active = selectActiveWindow(state);
  for (const w of state.windows) if (w.id !== active?.id && !w.minimized) state.minimize(w.id);
}

/** « Afficher le bureau » : réduit toutes les fenêtres. */
export function showDesktop(): void {
  const state = windows();
  for (const w of state.windows) if (!w.minimized) state.minimize(w.id);
}

/** « Tout ramener au premier plan » : restaure les fenêtres réduites. */
export function bringAllToFront(): void {
  const state = windows();
  for (const w of [...state.windows].sort((a, b) => a.z - b.z)) state.focus(w.id);
}

// ─── Plein écran du navigateur ───────────────────────────────────────
function subscribeFullscreen(callback: () => void): () => void {
  document.addEventListener("fullscreenchange", callback);
  return () => document.removeEventListener("fullscreenchange", callback);
}

export function useIsFullscreen(): boolean {
  return useSyncExternalStore(
    subscribeFullscreen,
    () => document.fullscreenElement !== null,
    () => false,
  );
}

export const fullscreenSupported = (): boolean => typeof document !== "undefined" && document.fullscreenEnabled;

export async function toggleFullscreen(): Promise<void> {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch {
    // Refus du navigateur (iframe, réglage) : rien à faire.
  }
}

// ─── Menu Édition ────────────────────────────────────────────────────
// Ouvrir un menu déplace le focus : on mémorise le dernier élément focalisé hors de la barre de menus
// pour y rejouer la commande (annuler, copier, tout sélectionner…).
let lastFocused: HTMLElement | null = null;

export function trackFocusOutsideMenus(): () => void {
  const onFocusIn = (event: FocusEvent) => {
    const target = event.target;
    if (target instanceof HTMLElement && !target.closest("[data-menubar]")) lastFocused = target;
  };
  document.addEventListener("focusin", onFocusIn);
  return () => document.removeEventListener("focusin", onFocusIn);
}

function isEditable(element: Element | null): element is HTMLInputElement | HTMLTextAreaElement | HTMLElement {
  if (!element) return false;
  if (element instanceof HTMLTextAreaElement) return !element.readOnly && !element.disabled;
  if (element instanceof HTMLInputElement) {
    return (
      !element.readOnly &&
      !element.disabled &&
      ["text", "email", "search", "url", "tel", "password", ""].includes(element.type)
    );
  }
  return element instanceof HTMLElement && element.isContentEditable;
}

export function hasEditableFocus(): boolean {
  return isEditable(lastFocused) && document.contains(lastFocused);
}

export type EditCommand = "undo" | "redo" | "cut" | "copy" | "paste" | "selectAll";

function restoreFocus(): HTMLElement | null {
  if (lastFocused && document.contains(lastFocused)) {
    lastFocused.focus({ preventScroll: true });
    return lastFocused;
  }
  return null;
}

function legacyCommand(command: string, value?: string): boolean {
  // execCommand est dépréciée mais reste la seule façon d'agir sur l'historique d'annulation natif.
  const doc = document as Document & { execCommand: (command: string, ui?: boolean, value?: string) => boolean };
  return doc.execCommand(command, false, value);
}

export async function runEditCommand(command: EditCommand): Promise<void> {
  const target = restoreFocus();
  if (command === "paste") {
    if (!isEditable(target)) return;
    try {
      const text = await navigator.clipboard.readText();
      target.focus({ preventScroll: true });
      legacyCommand("insertText", text);
    } catch {
      // Presse-papiers refusé par le navigateur.
    }
    return;
  }
  if (command === "copy" && !isEditable(target)) {
    const text = window.getSelection()?.toString() ?? "";
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Presse-papiers refusé par le navigateur.
    }
    return;
  }
  if (command === "selectAll" && !isEditable(target)) {
    // Sélectionne le contenu de la fenêtre active plutôt que toute la page.
    const active = selectActiveWindow(windows());
    const content = active
      ? document.querySelector(`[data-testid="window-${active.appId}"] [data-window-content]`)
      : null;
    if (content) {
      const range = document.createRange();
      range.selectNodeContents(content);
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
    }
    return;
  }
  legacyCommand(command);
}

import { createContext, useContext } from "react";

/** Emplacement de la barre d'outils unifiée de la fenêtre (null hors fenêtre de bureau : barre rendue en ligne). */
export const ToolbarSlotContext = createContext<HTMLElement | null>(null);

export function useToolbarSlot(): HTMLElement | null {
  return useContext(ToolbarSlotContext);
}

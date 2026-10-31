import { create } from "zustand";

export type Offset = { x: number; y: number };

type DesktopLayoutState = {
  /** Décalage (px) de chaque élément du bureau par rapport à sa position par défaut. En mémoire seulement. */
  offsets: Record<string, Offset>;
  /** Élément en mode « déplacement au clavier ». */
  moving: string | null;
  announcement: string;
  setOffset: (id: string, offset: Offset) => void;
  setMoving: (id: string | null) => void;
  announce: (message: string) => void;
};

/**
 * Disposition du bureau modifiée par le visiteur (glisser-déposer, clavier). Volontairement NON persistée :
 * au rechargement, tout revient aux positions par défaut (celles de l'admin à partir de la v1.7).
 * v1.13 : un admin connecté enregistre la position d'arrivée dans les réglages (useDesktopDrag).
 */
export const useDesktopLayoutStore = create<DesktopLayoutState>()((set) => ({
  offsets: {},
  moving: null,
  announcement: "",
  setOffset: (id, offset) => set((s) => ({ offsets: { ...s.offsets, [id]: offset } })),
  setMoving: (moving) => set({ moving }),
  announce: (announcement) => set({ announcement }),
}));

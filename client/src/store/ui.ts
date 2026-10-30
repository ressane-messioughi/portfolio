import { create } from "zustand";

/** Panneaux système du bureau (un seul ouvert à la fois). */
export type SystemPanel = "spotlight" | "control-center" | null;

type UiState = {
  panel: SystemPanel;
  /** Luminosité de l'écran simulée (0,4 à 1), réglée depuis le Centre de contrôle. */
  brightness: number;
  openPanel: (panel: Exclude<SystemPanel, null>) => void;
  togglePanel: (panel: Exclude<SystemPanel, null>) => void;
  closePanel: () => void;
  setBrightness: (value: number) => void;
};

export const useUiStore = create<UiState>()((set, get) => ({
  panel: null,
  brightness: 1,
  openPanel: (panel) => set({ panel }),
  togglePanel: (panel) => set({ panel: get().panel === panel ? null : panel }),
  closePanel: () => set({ panel: null }),
  setBrightness: (value) => set({ brightness: Math.min(1, Math.max(0.4, value)) }),
}));

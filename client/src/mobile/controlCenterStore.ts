import { create } from "zustand";

/**
 * Centre de contrôle iOS (v1.12) : état purement local, aucune route. Luminosité appliquée réellement
 * (filtre CSS de l'écran), lampe torche simulée (halo blanc), le reste est décoratif.
 */
type ControlCenterState = {
  open: boolean;
  airplane: boolean;
  cellular: boolean;
  wifi: boolean;
  bluetooth: boolean;
  rotationLock: boolean;
  torch: boolean;
  /** 0.3 → 1 (filtre `brightness`). */
  brightness: number;
  /** 0 → 1. */
  volume: number;
  setOpen: (open: boolean) => void;
  toggle: (key: "airplane" | "cellular" | "wifi" | "bluetooth" | "rotationLock" | "torch") => void;
  setBrightness: (value: number) => void;
  setVolume: (value: number) => void;
};

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));

export const useControlCenter = create<ControlCenterState>()((set, get) => ({
  open: false,
  airplane: false,
  cellular: true,
  wifi: true,
  bluetooth: true,
  rotationLock: false,
  torch: false,
  brightness: 1,
  volume: 0.6,
  setOpen: (open) => set({ open }),
  toggle: (key) => {
    const next = !get()[key];
    // Mode avion : coupe réseau cellulaire et Wi-Fi (comme iOS) ; les rallumer le désactive.
    if (key === "airplane")
      set(next ? { airplane: true, cellular: false, wifi: false } : { airplane: false, cellular: true });
    else if ((key === "cellular" || key === "wifi") && next) set({ [key]: true, airplane: false });
    else set({ [key]: next });
  },
  setBrightness: (value) => set({ brightness: 0.3 + clamp01(value) * 0.7 }),
  setVolume: (value) => set({ volume: clamp01(value) }),
}));

/** Position 0 → 1 du curseur de luminosité. */
export const brightnessLevel = (brightness: number) => (brightness - 0.3) / 0.7;

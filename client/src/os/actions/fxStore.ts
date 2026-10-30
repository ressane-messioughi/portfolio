import { create } from "zustand";

/** État des actions visuelles v1.10 (pluie d'emoji, message plein écran, fond temporaire, texte pour le Terminal). */
export type RainState = { emoji: string[]; durationMs: number; key: number };
export type SplashState = {
  title: string;
  text: string;
  theme: "dark" | "light" | "accent";
  durationMs: number | null;
  key: number;
};
export type WallpaperOverride = { mode: "scene" | "image" | "video"; scene: string | null; url: string | null };
export type PendingPrint = { id: number; lines: string[] };

type FxState = {
  rain: RainState | null;
  splash: SplashState | null;
  wallpaper: WallpaperOverride | null;
  /** Lignes `print` venues d'un easter egg, en attente d'affichage dans le Terminal. */
  prints: PendingPrint[];
  setRain: (rain: RainState | null) => void;
  setSplash: (splash: SplashState | null) => void;
  setWallpaper: (wallpaper: WallpaperOverride | null) => void;
  pushPrint: (lines: string[]) => void;
  takePrints: () => PendingPrint[];
};

let counter = 0;
export const nextFxKey = () => ++counter;

export const useFxStore = create<FxState>()((set, get) => ({
  rain: null,
  splash: null,
  wallpaper: null,
  prints: [],
  setRain: (rain) => set({ rain }),
  setSplash: (splash) => set({ splash }),
  setWallpaper: (wallpaper) => set({ wallpaper }),
  pushPrint: (lines) => set({ prints: [...get().prints, { id: nextFxKey(), lines }] }),
  takePrints: () => {
    const { prints } = get();
    if (prints.length) set({ prints: [] });
    return prints;
  },
}));

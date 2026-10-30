import { create } from "zustand";

/** Préférence locale du visiteur (F41) : fond photo ou vidéo ; `null` = réglage de l'admin. Aucun appel API. */
export type WallpaperPref = "image" | "video";

const STORAGE_KEY = "wallpaper_pref";

function read(): WallpaperPref | null {
  try {
    const value = window.localStorage.getItem(STORAGE_KEY);
    return value === "image" || value === "video" ? value : null;
  } catch {
    return null;
  }
}

type State = { pref: WallpaperPref | null; setPref: (pref: WallpaperPref) => void };

export const useWallpaperPref = create<State>()((set) => ({
  pref: read(),
  setPref: (pref) => {
    try {
      window.localStorage.setItem(STORAGE_KEY, pref);
    } catch {
      // Préférence gardée en mémoire seulement.
    }
    set({ pref });
  },
}));

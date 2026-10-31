import { create } from "zustand";

/** Préférence locale du visiteur (F41) : fond photo ou vidéo ; `null` = réglage de l'admin. Aucun appel API. */
export type WallpaperPref = "image" | "video" | "slideshow";

const STORAGE_KEY = "wallpaper_pref";

function read(): WallpaperPref | null {
  try {
    const value = window.localStorage.getItem(STORAGE_KEY);
    return value === "image" || value === "video" || value === "slideshow" ? value : null;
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

/** v1.13 : modes de fond proposés au visiteur (Centre de contrôle), dans l'ordre du bouton. */
export function availableWallpaperModes(s: {
  wallpaperImageUrl: string | null;
  wallpaperVideoUrl: string | null;
  wallpaperSlideshow: { enabled: boolean; images: string[] };
}): WallpaperPref[] {
  const modes: WallpaperPref[] = [];
  if (s.wallpaperImageUrl) modes.push("image");
  if (s.wallpaperVideoUrl) modes.push("video");
  if (s.wallpaperSlideshow.enabled && s.wallpaperSlideshow.images.length > 1) modes.push("slideshow");
  return modes;
}

export const WALLPAPER_PREF_LABELS: Record<WallpaperPref, string> = {
  image: "Photo",
  video: "Vidéo",
  slideshow: "Diaporama",
};

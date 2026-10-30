/** Fonds d'écran originaux livrés avec le site (client/public/assets/wallpapers). */
export type WallpaperPreset = { id: string; label: string; url: string; thumb: string };

export const WALLPAPER_PRESETS: WallpaperPreset[] = [
  { id: "aube", label: "Aube", url: "/assets/wallpapers/aube.webp", thumb: "/assets/wallpapers/aube-thumb.webp" },
  { id: "lagon", label: "Lagon", url: "/assets/wallpapers/lagon.webp", thumb: "/assets/wallpapers/lagon-thumb.webp" },
  {
    id: "nebuleuse",
    label: "Nébuleuse",
    url: "/assets/wallpapers/nebuleuse.webp",
    thumb: "/assets/wallpapers/nebuleuse-thumb.webp",
  },
  {
    id: "graphite",
    label: "Graphite",
    url: "/assets/wallpapers/graphite.webp",
    thumb: "/assets/wallpapers/graphite-thumb.webp",
  },
];

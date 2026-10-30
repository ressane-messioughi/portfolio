import { lazy, type ComponentType, type LazyExoticComponent } from "react";
import type { SceneProps } from "./scenes/types";

/**
 * Registre des fonds animés (API §6 bis : la liste est définie côté client, le serveur ne valide que le format
 * `^[a-z0-9-]{1,40}$`). Toutes les scènes sont originales, chargées à la demande, légères (canvas 2D en basse
 * résolution, 24–30 i/s) et s'arrêtent quand l'onglet est masqué ; image fixe en `prefers-reduced-motion`.
 */
export type WallpaperScene = {
  id: string;
  label: string;
  /** Miniature : fond CSS (aucun téléchargement) ou image. */
  preview: string;
  component: LazyExoticComponent<ComponentType<SceneProps>>;
};

export const DEFAULT_SCENE_ID = "city-night";

export const WALLPAPER_SCENES: WallpaperScene[] = [
  {
    id: "city-night",
    label: "Ville de nuit",
    preview: "url(/assets/wallpapers/scene-thumb.webp) center / cover, linear-gradient(180deg,#0b1636,#1b2a55)",
    component: lazy(async () => ({ default: (await import("./CityNightWallpaper")).CityNightWallpaper })),
  },
  {
    id: "aurora",
    label: "Aurore boréale",
    preview:
      "radial-gradient(60% 30% at 40% 32%, rgb(72 255 170 / 0.55), transparent 70%), radial-gradient(45% 25% at 70% 25%, rgb(190 110 255 / 0.45), transparent 70%), linear-gradient(180deg,#01040d 0%,#04122a 55%,#07121c 70%,#0d3b45 100%)",
    component: lazy(() => import("./scenes/AuroraScene")),
  },
  {
    id: "ocean-night",
    label: "Océan nocturne",
    preview:
      "radial-gradient(8% 12% at 68% 24%, #f4f8ff 40%, transparent 45%), radial-gradient(30% 30% at 68% 24%, rgb(200 225 255 / 0.35), transparent 70%), linear-gradient(90deg, transparent 62%, rgb(225 238 255 / 0.35) 66%, rgb(225 238 255 / 0.35) 70%, transparent 74%) 0 60% / 100% 40% no-repeat, linear-gradient(180deg,#030816 0%,#1d3a66 60%,#081a33 60%,#02070f 100%)",
    component: lazy(() => import("./scenes/OceanNightScene")),
  },
  {
    id: "galaxy",
    label: "Galaxie",
    preview:
      "radial-gradient(18% 10% at 52% 50%, rgb(255 236 205 / 0.9), transparent 70%), radial-gradient(45% 22% at 52% 50%, rgb(169 200 255 / 0.4), transparent 70%), radial-gradient(45% 40% at 30% 30%, rgb(91 33 182 / 0.5), transparent 70%), #03020c",
    component: lazy(() => import("./scenes/GalaxyScene")),
  },
  {
    id: "fluid-dusk",
    label: "Dégradé crépuscule",
    preview:
      "radial-gradient(60% 60% at 25% 70%, rgb(255 122 89 / 0.9), transparent 70%), radial-gradient(55% 55% at 70% 35%, rgb(255 64 129 / 0.85), transparent 70%), radial-gradient(60% 50% at 45% 10%, rgb(124 77 255 / 0.9), transparent 70%), #1b0f3b",
    component: lazy(async () => ({ default: (await import("./scenes/FluidGradientScene")).FluidDuskScene })),
  },
  {
    id: "fluid-lagoon",
    label: "Dégradé lagon",
    preview:
      "radial-gradient(60% 60% at 20% 75%, rgb(0 200 180 / 0.9), transparent 70%), radial-gradient(55% 55% at 72% 30%, rgb(30 136 229 / 0.9), transparent 70%), radial-gradient(50% 45% at 50% 10%, rgb(120 220 255 / 0.8), transparent 70%), #03213a",
    component: lazy(async () => ({ default: (await import("./scenes/FluidGradientScene")).FluidLagoonScene })),
  },
  {
    id: "rain-glass",
    label: "Pluie sur la vitre",
    preview:
      "radial-gradient(8% 12% at 20% 62%, rgb(255 170 80 / 0.9), transparent 70%), radial-gradient(8% 12% at 58% 70%, rgb(90 170 255 / 0.85), transparent 70%), radial-gradient(9% 13% at 75% 60%, rgb(255 140 60 / 0.8), transparent 70%), linear-gradient(180deg,#070b18,#1d1a2e 75%,#0c0d18)",
    component: lazy(() => import("./scenes/RainGlassScene")),
  },
];

/** Scène correspondant à l'identifiant ; un identifiant inconnu renvoie la scène par défaut (jamais d'écran vide). */
export function getScene(id: string | null | undefined): WallpaperScene {
  return WALLPAPER_SCENES.find((scene) => scene.id === id) ?? WALLPAPER_SCENES[0];
}

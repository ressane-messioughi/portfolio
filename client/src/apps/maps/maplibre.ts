/**
 * Point d'entrée unique de MapLibre pour les apps cartes : build ESM 6.x sans `eval` ni `new Function` (CSP R-40),
 * worker servi depuis notre origine (`worker-src 'self' blob:`), au lieu d'une URL relative à `import.meta.url`
 * qui ne survit pas au bundling.
 */
import { setWorkerUrl, type StyleSpecification } from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import "maplibre-gl/dist/maplibre-gl.css";
import "./maps.css";

setWorkerUrl(workerUrl);

export { LngLatBounds, Map as MapLibreMap, Marker, Popup } from "maplibre-gl";
export type { GeoJSONSource, StyleSpecification } from "maplibre-gl";

/** Styles OpenFreeMap copiés dans le dépôt (R-41) : seuls tuiles, sprites et glyphes viennent d'OpenFreeMap. */
const STYLE_LOADERS = {
  standard: () => import("./styles/liberty.json?raw"),
  light: () => import("./styles/positron.json?raw"),
  dark: () => import("./styles/dark.json?raw"),
} as const;
export type MapStyleId = keyof typeof STYLE_LOADERS;
export const MAP_STYLE_IDS = Object.keys(STYLE_LOADERS) as MapStyleId[];

export async function loadMapStyle(id: MapStyleId): Promise<StyleSpecification> {
  const raw = (await STYLE_LOADERS[id]()).default;
  return JSON.parse(raw) as StyleSpecification;
}

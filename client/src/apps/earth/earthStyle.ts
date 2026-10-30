import { loadMapStyle, type StyleSpecification } from "../maps/maplibre";

type Layer = StyleSpecification["layers"][number];

const GIBS = "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best";
/** EOX s2cloudless **2016** uniquement (CC BY 4.0) : les millésimes 2018+ sont en CC BY-NC-SA, jamais utilisés. */
const EOX_2016 = "https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/{z}/{y}/{x}.jpg";
/** MNT Terrarium (AWS Open Data « Terrain Tiles »), z 0–15. */
const TERRARIUM = "https://elevation-tiles-prod.s3.amazonaws.com/terrarium/{z}/{x}/{y}.png";

const LINK = (href: string, text: string) => `<a href="${href}" target="_blank" rel="noopener noreferrer">${text}</a>`;
const EOX_ATTRIBUTION = `EOxCloudless 2016 ${LINK("https://cloudless.eox.at", "cloudless.eox.at")} by EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2016), ${LINK("https://creativecommons.org/licenses/by/4.0/", "CC BY 4.0")}`;
const NASA_ATTRIBUTION = `Imagerie ${LINK("https://earthdata.nasa.gov/gibs", "NASA GIBS")} · Blue Marble (domaine public)`;
const DEM_ATTRIBUTION = `Relief : ${LINK("https://github.com/tilezen/joerd/blob/master/docs/attribution.md", "Terrain Tiles")} (Mapzen, AWS Open Data : SRTM, GMTED2010, ETOPO1, Copernicus EU-DEM…)`;

export const OCEAN = "#173f66";
/** Blue Marble n'existe que jusqu'au niveau 8 (GoogleMapsCompatible_Level8) : fondu vers OpenFreeMap entre 6 et 7,5. */
const FADE_START = 6;
const FADE_END = 7.5;

export type Imagery = "satellite" | "bluemarble";
export const DEM_SOURCE = "dem";
/** Calques propres à chaque imagerie (visibilité basculée sans recharger le style). */
export const IMAGERY_LAYERS: Record<Imagery, string[]> = { satellite: ["eox"], bluemarble: ["bluemarble"] };
export const VECTOR_BASE_PREFIX = "ofm-base-";
export const LABEL_PREFIX = "ofm-label-";
export const HILLSHADE_LAYER = "hillshade";

const isLabelLayer = (layer: Layer) => layer.type === "symbol" || (layer.type === "line" && /boundary/.test(layer.id));

/**
 * Style du globe : imagerie EOX 2016 (défaut) ou Blue Marble, ombrage du relief (Terrarium), noms et frontières
 * OpenFreeMap (copie locale) au-dessus. Les calques vectoriels de fond ne servent qu'au mode Blue Marble
 * au-delà du zoom 6 (aucune tuile vectorielle demandée avant).
 */
export async function buildEarthStyle(imagery: Imagery): Promise<StyleSpecification> {
  const vector = await loadMapStyle("standard");
  const visible = (on: boolean) => ({ visibility: on ? ("visible" as const) : ("none" as const) });
  const base: Layer[] = [];
  const labels: Layer[] = [];
  for (const layer of vector.layers) {
    if (layer.type === "background") continue;
    if (isLabelLayer(layer)) labels.push({ ...layer, id: LABEL_PREFIX + layer.id } as Layer);
    else
      base.push({
        ...layer,
        id: VECTOR_BASE_PREFIX + layer.id,
        minzoom: Math.max(layer.minzoom ?? 0, FADE_START),
        layout: { ...(layer.layout ?? {}), ...visible(imagery === "bluemarble") },
      } as Layer);
  }
  return {
    version: 8,
    projection: { type: "globe" },
    glyphs: vector.glyphs,
    sprite: vector.sprite,
    sources: {
      ...vector.sources,
      eox: { type: "raster", tiles: [EOX_2016], tileSize: 256, maxzoom: 15, attribution: EOX_ATTRIBUTION },
      bluemarble: {
        type: "raster",
        tiles: [`${GIBS}/BlueMarble_ShadedRelief_Bathymetry/default/GoogleMapsCompatible_Level8/{z}/{y}/{x}.jpeg`],
        tileSize: 256,
        maxzoom: 8,
        attribution: NASA_ATTRIBUTION,
      },
      [DEM_SOURCE]: {
        type: "raster-dem",
        tiles: [TERRARIUM],
        encoding: "terrarium",
        tileSize: 256,
        maxzoom: 15,
        attribution: DEM_ATTRIBUTION,
      },
    },
    layers: [
      // Fond de secours (océan) tant que les tuiles ne sont pas arrivées.
      { id: "ocean", type: "background", paint: { "background-color": OCEAN } },
      ...base,
      {
        id: "bluemarble",
        type: "raster",
        source: "bluemarble",
        layout: visible(imagery === "bluemarble"),
        paint: { "raster-opacity": ["interpolate", ["linear"], ["zoom"], FADE_START, 1, FADE_END, 0] },
      },
      { id: "eox", type: "raster", source: "eox", layout: visible(imagery === "satellite") },
      {
        id: HILLSHADE_LAYER,
        type: "hillshade",
        source: DEM_SOURCE,
        paint: {
          "hillshade-exaggeration": 0.35,
          "hillshade-shadow-color": "#1d2a36",
          "hillshade-highlight-color": "#ffffff",
        },
      },
      ...labels,
    ],
    sky: {
      "sky-color": "#000000",
      "horizon-color": "#4a7fd1",
      "fog-color": "#4a7fd1",
      "atmosphere-blend": ["interpolate", ["linear"], ["zoom"], 0, 1, 5, 1, 7, 0],
    },
  };
}

import type { Feature, Polygon } from "geojson";
import { apiFetch } from "@/lib/api";

/** Repère public (API §6 quattuordecies) : coordonnées déjà arrondies par le serveur selon `precision`. */
export type PlaceCategory = "home" | "work" | "experience" | "education" | "other";

export type Place = {
  id: number;
  title: string;
  category: PlaceCategory;
  icon: string;
  color: string;
  description: string;
  url: string | null;
  imageUrl: string | null;
  published: boolean;
  lat: number;
  lng: number;
  precision: "exact" | "street" | "city" | "region";
  order: number;
  createdAt: string;
  updatedAt: string;
};

export const PLACES_PATH = "/api/places";
export const GEO_SEARCH_PATH = "/api/geo/search";

export const CATEGORY_LABELS: Record<PlaceCategory, string> = {
  home: "Domicile",
  work: "Travail",
  experience: "Expériences",
  education: "Formation",
  other: "Autres",
};

export type GeoResult = {
  name: string;
  displayName: string;
  lat: number;
  lng: number;
  /** [sud, ouest, nord, est] */
  bbox: [number, number, number, number] | null;
  type: string;
};

/** Recherche Nominatim via le proxy du serveur : appelée uniquement à la validation (pas d'autocomplétion). */
export async function searchPlaces(q: string, signal?: AbortSignal): Promise<GeoResult[]> {
  const { items } = await apiFetch<{ items: GeoResult[] }>(GEO_SEARCH_PATH, { query: { q }, signal, auth: false });
  return items;
}

/** Bus géographique de l'OS (frontend) : événements `geo:moveend` (eggs `geo`) et vols vers Terre (GPS du Terminal). */
export { emitGeoMoveEnd } from "@/os/geoBus";

export const OSM_ATTRIBUTION =
  '<a href="https://openfreemap.org" target="_blank" rel="noopener noreferrer">OpenFreeMap</a> © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap contributors</a>';

/** Polygone (64 points) d'un cercle géodésique approché, pour le rayon du MapPicker. */
export function circlePolygon(lat: number, lng: number, radiusKm: number): Feature<Polygon> {
  const points: [number, number][] = [];
  const earthKm = 6371;
  const angular = radiusKm / earthKm;
  const latRad = (lat * Math.PI) / 180;
  const lngRad = (lng * Math.PI) / 180;
  for (let i = 0; i <= 64; i++) {
    const bearing = (i / 64) * 2 * Math.PI;
    const pLat = Math.asin(
      Math.sin(latRad) * Math.cos(angular) + Math.cos(latRad) * Math.sin(angular) * Math.cos(bearing),
    );
    const pLng =
      lngRad +
      Math.atan2(
        Math.sin(bearing) * Math.sin(angular) * Math.cos(latRad),
        Math.cos(angular) - Math.sin(latRad) * Math.sin(pLat),
      );
    points.push([(((pLng * 180) / Math.PI + 540) % 360) - 180, (pLat * 180) / Math.PI]);
  }
  return { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [points] } };
}

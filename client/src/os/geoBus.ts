/**
 * Bus géographique de l'OS (API v1.11 §6 quattuordecies, « GPS dans le Terminal ») :
 * - `requestFlyTo` : demande de vol (mise en attente si Terre n'est pas montée) + événement `geo:flyto` ;
 * - `consumePendingFlyTo` : Terre lit la demande en attente (au montage et à chaque `geo:flyto`) ;
 * - `emitGeoMoveEnd` : fin de mouvement d'une carte → événement `geo:moveend` (eggs `geo`).
 */
export type GeoView = { lat: number; lng: number; zoom?: number };
export type GeoMoveEndDetail = { app: "maps" | "earth"; lat: number; lng: number; zoom: number };

export const GEO_FLYTO_EVENT = "geo:flyto";
export const GEO_MOVEEND_EVENT = "geo:moveend";

let pending: GeoView | null = null;

export function requestFlyTo(view: GeoView): void {
  pending = { lat: view.lat, lng: view.lng, zoom: view.zoom ?? 12 };
  window.dispatchEvent(new Event(GEO_FLYTO_EVENT));
}

export function consumePendingFlyTo(): GeoView | null {
  const view = pending;
  pending = null;
  return view;
}

export function emitGeoMoveEnd(detail: GeoMoveEndDetail): void {
  window.dispatchEvent(new CustomEvent<GeoMoveEndDetail>(GEO_MOVEEND_EVENT, { detail }));
}

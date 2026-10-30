import fs from "node:fs";
import { Reader, type CityResponse } from "maxmind";

/** Localisation approximative d'une IP (ville, région, pays), d'après la base DB-IP City Lite (CC BY 4.0). */
export type GeoInfo = { city: string | null; region: string | null; country: string | null; latitude: number | null; longitude: number | null };

export type GeoLookup = (ip: string) => GeoInfo | null;

const pick = (names: { fr?: string; en?: string } | undefined) => names?.fr ?? names?.en ?? null;

/** Charge la base une fois ; sans fichier (dev, tests) ou en cas d'erreur, la recherche renvoie toujours null. */
export function createGeoLookup(dbPath: string | null): GeoLookup {
  if (!dbPath || !fs.existsSync(dbPath)) return () => null;
  let reader: Reader<CityResponse>;
  try {
    reader = new Reader<CityResponse>(fs.readFileSync(dbPath));
  } catch {
    return () => null;
  }
  return (ip) => {
    try {
      const hit = reader.get(ip.replace(/^::ffff:/, ""));
      if (!hit) return null;
      return {
        city: pick(hit.city?.names),
        region: pick(hit.subdivisions?.[0]?.names),
        country: pick(hit.country?.names),
        latitude: hit.location?.latitude ?? null,
        longitude: hit.location?.longitude ?? null,
      };
    } catch {
      return null;
    }
  };
}

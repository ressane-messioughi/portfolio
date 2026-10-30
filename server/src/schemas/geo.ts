import { z } from "zod";

// API v1.11 §6 quattuordecies — GET /api/geo/search?q=

export const geoSearchQuery = z.object({
  q: z
    .string({ error: "Recherche attendue (2 à 120 caractères)." })
    .trim()
    .min(2, { error: "Au moins 2 caractères." })
    .max(120, { error: "Au plus 120 caractères." }),
});
export type GeoSearchQuery = z.infer<typeof geoSearchQuery>;

/** Clé de cache : minuscules, espaces réduits. */
export const normalizeGeoQuery = (q: string): string => q.trim().toLowerCase().replace(/\s+/g, " ");

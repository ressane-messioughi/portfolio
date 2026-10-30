import { z } from "zod";
import { normalizeGeoQuery } from "../schemas/geo.js";
import { HttpError } from "../utils/HttpError.js";
import type { Logger } from "../utils/logger.js";

// API v1.11 §6 quattuordecies — proxy Nominatim conforme à sa politique d'usage (hôte fixe, User-Agent identifié,
// 1 requête/s pour tout le serveur, cache 7 jours) + durcissement S3 (R-32 à R-35).

export const NOMINATIM_URL = "https://nominatim.openstreetmap.org/search";
export const GEO_USER_AGENT = "ressane-portfolio/1.11 (+https://ressane.fr)";
export const GEO_CACHE_TTL_MS = 7 * 24 * 3600 * 1000;
export const GEO_CACHE_MAX = 5000; // R-35 : LRU
export const GEO_QUEUE_MAX = 20; // R-32
export const GEO_MAX_WAIT_MS = 5000; // R-32
export const GEO_DAILY_MAX = 1000; // R-33 : requêtes amont par jour (UTC), le cache ne compte pas
export const GEO_TIMEOUT_MS = 5000; // R-34
export const GEO_BODY_MAX = 256 * 1024; // R-34

export type GeoItem = { name: string; displayName: string; lat: number; lng: number; bbox: [number, number, number, number] | null; type: string };

/** Erreur 429 portant un `Retry-After` (secondes), posé par la route. */
export class GeoBusyError extends HttpError {
  constructor(readonly retryAfterSec: number, message: string) {
    super(429, "RATE_LIMITED", message);
  }
}

const upstreamError = () => new HttpError(502, "UPSTREAM_UNAVAILABLE", "Recherche de lieu indisponible pour le moment.");

/** R-34 : réponse revalidée ; un élément invalide est ignoré, une réponse qui n'est pas un tableau → 502. */
const coord = z.union([z.string().max(40), z.number()]).transform(Number).pipe(z.number().finite());
const optionalText = (max: number) => z.string().max(max).optional().transform((v) => v ?? "");
const nominatimItem = z.object({
  lat: coord.pipe(z.number().min(-90).max(90)),
  lon: coord.pipe(z.number().min(-180).max(180)),
  display_name: optionalText(1000),
  name: optionalText(500),
  type: optionalText(100),
  addresstype: optionalText(100),
  boundingbox: z.unknown().optional().transform((v) => {
    const r = z.tuple([coord, coord, coord, coord]).safeParse(v);
    return r.success ? r.data : null;
  }),
});
const nominatimResponse = z.array(z.unknown()).max(50);

/** jsonv2 → contrat ; `boundingbox` Nominatim = [sud, nord, ouest, est] → bbox [s, w, n, e]. */
export function mapNominatim(raw: unknown): GeoItem[] {
  const list = nominatimResponse.safeParse(raw);
  if (!list.success) throw upstreamError();
  return list.data.slice(0, 5).flatMap((v) => {
    const r = nominatimItem.safeParse(v);
    if (!r.success) return [];
    const it = r.data;
    const displayName = it.display_name.slice(0, 500);
    const bb = it.boundingbox;
    return [{
      name: (it.name || displayName.split(",")[0]!.trim()).slice(0, 200),
      displayName,
      lat: it.lat,
      lng: it.lon,
      bbox: bb ? [bb[0], bb[2], bb[1], bb[3]] : null,
      type: (it.type || it.addresstype).slice(0, 60),
    }];
  });
}

/** Attend une promesse sans jamais rejeter. */
async function settle(p: Promise<unknown>): Promise<void> {
  try {
    await p;
  } catch {
    /* ignoré */
  }
}

/** R-34 : corps lu en flux, coupé au-delà de `max` octets. */
async function readLimited(res: Response, max: number): Promise<string> {
  const declared = Number(res.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > max) throw upstreamError();
  if (!res.body) return "";
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await settle(reader.cancel());
      throw upstreamError();
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}

export function createGeoService(deps: { fetch: typeof fetch; logger?: Logger; now?: () => Date; minIntervalMs?: number }) {
  const now = () => (deps.now ?? (() => new Date()))();
  const interval = deps.minIntervalMs ?? 1000;
  const cache = new Map<string, { items: GeoItem[]; at: number }>(); // ordre d'insertion = LRU
  const inflight = new Map<string, Promise<GeoItem[]>>();
  let tail: Promise<unknown> = Promise.resolve();
  let nextSlot = 0; // instant (horloge réelle) du prochain appel amont autorisé
  let waiting = 0;
  let day = "";
  let dayCount = 0;

  /** R-33 : quota amont du jour (UTC). */
  function takeDailySlot(): void {
    const d = now();
    const today = d.toISOString().slice(0, 10);
    if (today !== day) {
      day = today;
      dayCount = 0;
    }
    if (dayCount >= GEO_DAILY_MAX) {
      const midnight = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1);
      throw new GeoBusyError(Math.max(1, Math.ceil((midnight - d.getTime()) / 1000)), "Quota quotidien de recherches atteint. Réessayez demain.");
    }
    dayCount++;
  }

  /** R-32 : refus (429) si la file est pleine ou l'attente > 5 s. */
  function assertAdmissible(): void {
    const wait = Math.max(Date.now(), nextSlot) - Date.now();
    if (waiting >= GEO_QUEUE_MAX || wait > GEO_MAX_WAIT_MS) {
      throw new GeoBusyError(Math.max(1, Math.ceil(wait / 1000)), "Trop de recherches en cours. Réessayez dans quelques secondes.");
    }
  }

  /** File globale : un appel par `interval` (horloge réelle) ; admission vérifiée juste avant par `assertAdmissible`. */
  function throttled<T>(task: () => Promise<T>): Promise<T> {
    const start = Math.max(Date.now(), nextSlot);
    nextSlot = start + interval;
    waiting++;
    const previous = tail;
    const run = (async () => {
      await settle(previous);
      const delay = start - Date.now();
      if (delay > 0) await new Promise((r) => setTimeout(r, delay));
      waiting--;
      return task();
    })();
    tail = settle(run);
    return run;
  }

  async function fetchUpstream(q: string): Promise<GeoItem[]> {
    const url = new URL(NOMINATIM_URL);
    url.search = new URLSearchParams({ q, format: "jsonv2", limit: "5", "accept-language": "fr" }).toString();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), GEO_TIMEOUT_MS);
    try {
      const res = await deps.fetch(url, {
        headers: { "User-Agent": GEO_USER_AGENT, Accept: "application/json" },
        redirect: "error",
        signal: controller.signal,
      });
      if (!res.ok) throw upstreamError();
      let json: unknown;
      try {
        json = JSON.parse(await readLimited(res, GEO_BODY_MAX));
      } catch (err) {
        if (err instanceof HttpError) throw err;
        throw upstreamError();
      }
      return mapNominatim(json);
    } finally {
      clearTimeout(timer);
    }
  }

  function remember(key: string, items: GeoItem[]): void {
    cache.delete(key);
    cache.set(key, { items, at: now().getTime() });
    while (cache.size > GEO_CACHE_MAX) cache.delete(cache.keys().next().value!);
  }

  return {
    /** Cache frais → servi ; sinon Nominatim (file) ; en panne → cache expiré s'il existe, sinon 502. 429 → jamais masqué. */
    async search(q: string): Promise<GeoItem[]> {
      const key = normalizeGeoQuery(q);
      const hit = cache.get(key);
      if (hit && now().getTime() - hit.at < GEO_CACHE_TTL_MS) {
        cache.delete(key);
        cache.set(key, hit); // LRU : marqué récent
        return hit.items;
      }
      let pending = inflight.get(key);
      if (!pending) {
        try {
          assertAdmissible();
        } catch (err) {
          if (hit) return hit.items;
          throw err;
        }
        // S-24 : quota du jour décompté seulement au moment de l'envoi réel à Nominatim.
        const job = throttled(async () => {
          takeDailySlot();
          return fetchUpstream(key);
        });
        pending = (async () => {
          try {
            return await job;
          } finally {
            inflight.delete(key);
          }
        })();
        inflight.set(key, pending);
      }
      try {
        const items = await pending;
        remember(key, items);
        return items;
      } catch (err) {
        if (hit) return hit.items;
        if (err instanceof GeoBusyError) throw err;
        deps.logger?.warn({ err: err instanceof Error ? err.message : String(err) }, "geo : Nominatim indisponible");
        throw upstreamError();
      }
    },
  };
}

export type GeoService = ReturnType<typeof createGeoService>;

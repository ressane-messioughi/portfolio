import { useEffect, useRef, useState, type FormEvent } from "react";
import { Search, Tags, X } from "lucide-react";
import { cn } from "@/components/ui";
import { usePrefersReducedMotion } from "@/hooks/usePrefersReducedMotion";
import { toApiError } from "@/lib/api";
import { consumePendingFlyTo, emitGeoMoveEnd } from "@/os/geoBus";
import { searchPlaces, type GeoResult } from "../maps/geo";
import { MapLibreMap, Marker } from "../maps/maplibre";
import {
  DEM_SOURCE,
  HILLSHADE_LAYER,
  IMAGERY_LAYERS,
  LABEL_PREFIX,
  VECTOR_BASE_PREFIX,
  buildEarthStyle,
  type Imagery,
} from "./earthStyle";
import { ImageryControl, ReliefControls } from "./ReliefControls";
import { MapControls } from "../maps/MapControls";

export default function EarthApp() {
  const reducedMotion = usePrefersReducedMotion();
  const containerRef = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<MapLibreMap | null>(null);
  const [labels, setLabels] = useState(true);
  const [imagery, setImagery] = useState<Imagery>("satellite");
  const [relief, setRelief] = useState(true);
  const [exaggeration, setExaggeration] = useState(1.5);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<GeoResult[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    let instance: MapLibreMap | null = null;
    let cancelled = false;
    const create = async () => {
      const style = await buildEarthStyle("satellite");
      if (cancelled) return;
      const map = new MapLibreMap({
        container,
        style,
        center: [10, 30],
        zoom: 1.6,
        maxZoom: 15,
        maxPitch: 85,
        // Tuiles à la demande, cache borné (mémoire) : relief + imagerie restent légers.
        maxTileCacheSize: 256,
        attributionControl: { compact: false },
        fadeDuration: reducedMotion ? 0 : 300,
      });
      map
        .getCanvas()
        .setAttribute("aria-label", "Globe terrestre interactif. Flèches pour tourner, + et − pour zoomer.");
      map.on("moveend", () => {
        const center = map.getCenter();
        emitGeoMoveEnd({ app: "earth", lat: center.lat, lng: center.lng, zoom: map.getZoom() });
        // Repères de test (QA) : dernier centre et zoom émis.
        Object.assign(container.dataset, {
          lat: center.lat.toFixed(5),
          lng: center.lng.toFixed(5),
          zoom: map.getZoom().toFixed(2),
          pitch: map.getPitch().toFixed(1),
          bearing: map.getBearing().toFixed(1),
        });
      });
      instance = map;
      setMap(map);
    };
    void create();
    return () => {
      cancelled = true;
      abortRef.current?.abort();
      instance?.remove();
      setMap(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Vols demandés par l'OS (GPS du Terminal) : demande en attente au montage, puis à chaque `geo:flyto`.
  useEffect(() => {
    if (!map) return;
    let marker: Marker | null = null;
    const flyTo = () => {
      const view = consumePendingFlyTo();
      if (!view) return;
      marker?.remove();
      marker = new Marker({ color: "#ff453a" }).setLngLat([view.lng, view.lat]).addTo(map);
      marker.getElement().setAttribute("aria-hidden", "true");
      map.flyTo({
        center: [view.lng, view.lat],
        zoom: Math.min(view.zoom ?? 11, 15),
        duration: reducedMotion ? 0 : 3000,
        essential: !reducedMotion,
      });
    };
    flyTo();
    window.addEventListener("geo:flyto", flyTo);
    return () => {
      window.removeEventListener("geo:flyto", flyTo);
      marker?.remove();
    };
  }, [map, reducedMotion]);

  // Calques : noms/frontières, imagerie, relief (ombrage + `terrain`), sans recharger le style.
  useEffect(() => {
    if (!map) return;
    const apply = () => {
      const show = (id: string, on: boolean) => map.setLayoutProperty(id, "visibility", on ? "visible" : "none");
      for (const layer of map.getStyle().layers) {
        if (layer.id.startsWith(LABEL_PREFIX)) show(layer.id, labels);
        else if (layer.id.startsWith(VECTOR_BASE_PREFIX)) show(layer.id, imagery === "bluemarble");
      }
      for (const [kind, ids] of Object.entries(IMAGERY_LAYERS)) for (const id of ids) show(id, kind === imagery);
      show(HILLSHADE_LAYER, relief);
      map.setTerrain(relief ? { source: DEM_SOURCE, exaggeration } : null);
    };
    if (map.isStyleLoaded()) apply();
    else map.once("load", apply);
  }, [map, labels, imagery, relief, exaggeration]);

  // Nominatim : une requête par validation, jamais pendant la frappe (politique d'usage).
  const onSearch = async (event: FormEvent) => {
    event.preventDefault();
    const q = query.trim();
    if (q.length < 2) {
      setSearchError("Saisissez au moins 2 caractères.");
      return;
    }
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setSearching(true);
    setSearchError(null);
    try {
      const items = await searchPlaces(q, controller.signal);
      setResults(items);
      if (items.length > 0) goTo(items[0]);
    } catch (err) {
      const apiError = toApiError(err);
      if (apiError.code === "ABORTED") return;
      setResults(null);
      setSearchError(
        apiError.status === 502 ? "Le service de recherche est indisponible, réessayez plus tard." : apiError.message,
      );
    } finally {
      if (abortRef.current === controller) setSearching(false);
    }
  };

  const goTo = (result: GeoResult) => {
    if (!map) return;
    const duration = reducedMotion ? 0 : 2400;
    if (result.bbox) {
      const [s, w, n, e] = result.bbox;
      map.fitBounds(
        [
          [w, s],
          [e, n],
        ],
        { padding: 60, maxZoom: 12, duration, essential: !reducedMotion },
      );
    } else {
      map.flyTo({ center: [result.lng, result.lat], zoom: 11, duration, essential: !reducedMotion });
    }
  };

  return (
    <div
      className="mac-map relative h-full overflow-hidden bg-black"
      data-testid="earth-app"
      data-theme="dark"
      data-relief={relief ? "true" : "false"}
      data-exaggeration={exaggeration}
      data-imagery={imagery}
    >
      <div className="absolute inset-0">
        <div ref={containerRef} className="h-full w-full" data-testid="earth-canvas" />
      </div>

      <div className="absolute top-3 left-1/2 w-[min(420px,calc(100%-24px))] -translate-x-1/2">
        <form
          role="search"
          onSubmit={onSearch}
          className="flex h-9 items-center gap-2 rounded-[10px] bg-[rgb(40_40_42/0.78)] px-3 shadow-[0_4px_18px_rgb(0_0_0/0.45)] ring-1 ring-white/12 backdrop-blur-2xl"
        >
          <Search size={15} className="shrink-0 text-white/60" aria-hidden="true" />
          <label htmlFor="earth-search" className="sr-only">
            Rechercher un lieu (valider avec Entrée)
          </label>
          <input
            id="earth-search"
            type="text"
            enterKeyHint="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            maxLength={120}
            placeholder="Rechercher un lieu"
            autoComplete="off"
            data-testid="earth-search"
            className="h-full min-w-0 flex-1 bg-transparent text-[13.5px] text-white placeholder:text-white/50 outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery("");
                setResults(null);
                setSearchError(null);
              }}
              aria-label="Effacer la recherche"
              className="grid h-5 w-5 cursor-pointer place-items-center rounded-full bg-white/25 text-black/80 outline-none focus-visible:ring-2 focus-visible:ring-mac-blue"
            >
              <X size={11} strokeWidth={3} aria-hidden="true" />
            </button>
          )}
          <button type="submit" className="sr-only" disabled={searching}>
            Rechercher
          </button>
        </form>

        <div aria-live="polite">
          {searching && <p className="mt-2 px-1 text-[12px] text-white/75">Recherche…</p>}
          {searchError && (
            <p
              role="alert"
              className="mt-2 rounded-[8px] bg-[rgb(40_40_42/0.85)] px-3 py-2 text-[12.5px] text-[#ff8a80]"
            >
              {searchError}
            </p>
          )}
          {results && !searching && (
            <div
              className="mt-2 overflow-hidden rounded-[10px] bg-[rgb(40_40_42/0.85)] p-1 shadow-[0_8px_28px_rgb(0_0_0/0.5)] ring-1 ring-white/12 backdrop-blur-2xl"
              data-testid="earth-results"
            >
              {results.length === 0 ? (
                <p className="px-2.5 py-1.5 text-[12.5px] text-white/70">Aucun lieu trouvé.</p>
              ) : (
                <ul>
                  {results.map((result) => (
                    <li key={`${result.lat},${result.lng},${result.displayName}`}>
                      <button
                        type="button"
                        onClick={() => goTo(result)}
                        data-testid="earth-result"
                        className="flex w-full cursor-pointer flex-col rounded-[7px] px-2.5 py-1.5 text-left outline-none hover:bg-white/[0.1] focus-visible:bg-mac-accent"
                      >
                        <span className="truncate text-[13px] text-white">{result.name || result.displayName}</span>
                        <span className="truncate text-[11px] text-white/60">{result.displayName}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <p className="px-2.5 pt-0.5 pb-1 text-[10.5px] text-white/60">
                Recherche : © OpenStreetMap contributors (Nominatim)
              </p>
            </div>
          )}
        </div>
      </div>

      <div className="absolute bottom-9 left-3">
        <ImageryControl value={imagery} onChange={setImagery} />
      </div>
      <div className="absolute right-3 bottom-8 flex flex-col items-center gap-2">
        <button
          type="button"
          onClick={() => setLabels((value) => !value)}
          aria-pressed={labels}
          aria-label="Afficher les noms et frontières"
          title="Noms et frontières"
          data-testid="earth-labels"
          className={cn(
            "grid h-8 w-8 cursor-pointer place-items-center rounded-[8px] shadow-[0_2px_10px_rgb(0_0_0/0.35)] ring-1 ring-white/10 backdrop-blur-xl outline-none focus-visible:ring-2 focus-visible:ring-mac-blue",
            labels ? "bg-mac-accent text-white" : "bg-[rgb(48_48_50/0.82)] text-white/80 hover:text-white",
          )}
        >
          <Tags size={15} aria-hidden="true" />
        </button>
        <ReliefControls
          map={map}
          relief={relief}
          onReliefChange={setRelief}
          exaggeration={exaggeration}
          onExaggerationChange={setExaggeration}
        />
        <MapControls map={map} testIdPrefix="earth" />
      </div>
    </div>
  );
}

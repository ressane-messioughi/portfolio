import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Crosshair, Search } from "lucide-react";
import { toApiError } from "@/lib/api";
import { MapLibreMap, Marker, loadMapStyle, type GeoJSONSource } from "./maplibre";
import { OSM_ATTRIBUTION, circlePolygon, searchPlaces, type GeoResult } from "./geo";
import { MapControls } from "./MapControls";

export type MapPickerValue = { lat: number; lng: number };

export type MapPickerProps = {
  value: MapPickerValue | null;
  onChange: (value: MapPickerValue) => void;
  /** Rayon affiché (km) ; avec `onRadiusChange`, le champ rayon devient éditable (0,1..5000). */
  radiusKm?: number;
  onRadiusChange?: (radiusKm: number) => void;
  height?: number;
  /** Nombre de décimales conservées (défaut 5). */
  decimals?: number;
  label?: string;
};

const CIRCLE_SOURCE = "picker-radius";
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const FIELD =
  "h-7 w-full rounded-[6px] bg-white/[0.08] px-2 text-[12.5px] text-white tabular-nums outline-none ring-1 ring-white/[0.08] focus-visible:ring-2 focus-visible:ring-mac-blue";

export default function MapPickerImpl({
  value,
  onChange,
  radiusKm,
  onRadiusChange,
  height = 260,
  decimals = 5,
  label = "Choisir un point sur la carte",
}: MapPickerProps) {
  const id = useId();
  const containerRef = useRef<HTMLDivElement>(null);
  const markerRef = useRef<Marker | null>(null);
  const onChangeRef = useRef(onChange);
  const [map, setMap] = useState<MapLibreMap | null>(null);
  const [styleReady, setStyleReady] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<GeoResult[] | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    onChangeRef.current = onChange;
  });

  const round = (n: number) => Number(n.toFixed(decimals));
  const emit = (lat: number, lng: number) =>
    onChangeRef.current({ lat: round(clamp(lat, -90, 90)), lng: round(clamp(lng, -180, 180)) });

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    let instance: MapLibreMap | null = null;
    let cancelled = false;
    const create = async () => {
      const style = await loadMapStyle("standard");
      if (cancelled) return;
      const map = new MapLibreMap({
        container,
        style,
        center: value ? [value.lng, value.lat] : [2.4, 46.6],
        zoom: value ? 9 : 4,
        attributionControl: { compact: true, customAttribution: OSM_ATTRIBUTION },
      });
      map.getCanvas().setAttribute("aria-label", `${label}. Flèches pour se déplacer, clic pour placer le point.`);
      map.on("click", (event) => emit(event.lngLat.lat, event.lngLat.lng));
      map.on("load", () => {
        map.addSource(CIRCLE_SOURCE, { type: "geojson", data: { type: "FeatureCollection", features: [] } });
        map.addLayer({
          id: "picker-radius-fill",
          type: "fill",
          source: CIRCLE_SOURCE,
          paint: { "fill-color": "#0a84ff", "fill-opacity": 0.15 },
        });
        map.addLayer({
          id: "picker-radius-line",
          type: "line",
          source: CIRCLE_SOURCE,
          paint: { "line-color": "#0a84ff", "line-width": 2 },
        });
        setStyleReady(true);
      });
      instance = map;
      setMap(map);
    };
    void create();
    return () => {
      cancelled = true;
      instance?.remove();
      markerRef.current = null;
      setMap(null);
      setStyleReady(false);
    };
    // Carte créée une seule fois ; la valeur initiale ne sert qu'au centrage.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Marqueur déplaçable synchronisé avec `value`.
  useEffect(() => {
    if (!map) return;
    if (!value) {
      markerRef.current?.remove();
      markerRef.current = null;
      return;
    }
    if (!markerRef.current) {
      const marker = new Marker({ color: "#ff453a", draggable: true }).setLngLat([value.lng, value.lat]).addTo(map);
      marker.on("dragend", () => {
        const position = marker.getLngLat();
        emit(position.lat, position.lng);
      });
      marker.getElement().setAttribute("aria-hidden", "true");
      markerRef.current = marker;
    } else {
      markerRef.current.setLngLat([value.lng, value.lat]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, value?.lat, value?.lng]);

  useEffect(() => {
    if (!map || !styleReady) return;
    const source = map.getSource<GeoJSONSource>(CIRCLE_SOURCE);
    source?.setData(
      value && radiusKm && radiusKm > 0
        ? circlePolygon(value.lat, value.lng, radiusKm)
        : { type: "FeatureCollection", features: [] },
    );
  }, [map, styleReady, value, radiusKm]);

  const onSearch = async (event: FormEvent) => {
    event.preventDefault();
    const q = query.trim();
    if (q.length < 2) return;
    setSearching(true);
    setSearchError(null);
    try {
      setResults(await searchPlaces(q));
    } catch (err) {
      setResults(null);
      setSearchError(toApiError(err).message);
    } finally {
      setSearching(false);
    }
  };

  const pickResult = (result: GeoResult) => {
    emit(result.lat, result.lng);
    setResults(null);
    if (result.bbox) {
      const [s, w, n, e] = result.bbox;
      map?.fitBounds(
        [
          [w, s],
          [e, n],
        ],
        { padding: 30, maxZoom: 14, duration: 0 },
      );
    } else {
      map?.jumpTo({ center: [result.lng, result.lat], zoom: 12 });
    }
  };

  const setNumber = (field: "lat" | "lng", raw: string) => {
    const n = Number(raw);
    if (raw === "" || Number.isNaN(n)) return;
    const next = { lat: value?.lat ?? 0, lng: value?.lng ?? 0, [field]: n };
    emit(next.lat, next.lng);
    map?.jumpTo({ center: [next.lng, next.lat] });
  };

  return (
    <div className="flex flex-col gap-2" role="group" aria-label={label} data-testid="map-picker">
      <form onSubmit={onSearch} className="flex gap-1.5" role="search">
        <label htmlFor={`${id}-q`} className="sr-only">
          Rechercher un lieu
        </label>
        <input
          id={`${id}-q`}
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Rechercher un lieu puis Entrée"
          minLength={2}
          maxLength={120}
          className={FIELD}
          data-testid="map-picker-search"
        />
        <button
          type="submit"
          disabled={searching}
          aria-label="Rechercher"
          className="grid h-7 w-8 shrink-0 cursor-pointer place-items-center rounded-[6px] bg-white/[0.12] text-white outline-none hover:bg-white/[0.18] focus-visible:ring-2 focus-visible:ring-mac-blue disabled:cursor-default disabled:opacity-60"
        >
          <Search size={14} aria-hidden="true" />
        </button>
      </form>
      {searchError && (
        <p role="alert" className="text-[12px] text-[#ff6961]">
          {searchError}
        </p>
      )}
      {results && (
        <div className="rounded-[8px] bg-white/[0.05] p-1 ring-1 ring-white/[0.08]">
          {results.length === 0 ? (
            <p className="px-2 py-1 text-[12px] text-white/60">Aucun résultat.</p>
          ) : (
            <ul>
              {results.map((result) => (
                <li key={`${result.lat},${result.lng},${result.displayName}`}>
                  <button
                    type="button"
                    onClick={() => pickResult(result)}
                    className="w-full cursor-pointer truncate rounded-[6px] px-2 py-1 text-left text-[12.5px] text-white/85 outline-none hover:bg-white/[0.08] focus-visible:ring-2 focus-visible:ring-mac-blue"
                    data-testid="map-picker-result"
                  >
                    {result.displayName}
                  </button>
                </li>
              ))}
            </ul>
          )}
          <p className="px-2 pt-1 text-[10.5px] text-white/65">© OpenStreetMap contributors</p>
        </div>
      )}
      <div className="mac-map relative overflow-hidden rounded-[8px] ring-1 ring-white/10" style={{ height }}>
        <div className="absolute inset-0">
          <div ref={containerRef} className="h-full w-full" />
        </div>
        <MapControls map={map} testIdPrefix="map-picker" className="absolute right-2 bottom-7 scale-90" />
      </div>
      <div className="grid grid-cols-[1fr_1fr_auto] items-end gap-2 text-[11.5px] text-white/70">
        <label className="flex flex-col gap-1">
          Latitude
          <input
            type="number"
            step="any"
            min={-90}
            max={90}
            value={value?.lat ?? ""}
            onChange={(event) => setNumber("lat", event.target.value)}
            className={FIELD}
            data-testid="map-picker-lat"
          />
        </label>
        <label className="flex flex-col gap-1">
          Longitude
          <input
            type="number"
            step="any"
            min={-180}
            max={180}
            value={value?.lng ?? ""}
            onChange={(event) => setNumber("lng", event.target.value)}
            className={FIELD}
            data-testid="map-picker-lng"
          />
        </label>
        <button
          type="button"
          onClick={() => {
            if (!map) return;
            const center = map.getCenter();
            emit(center.lat, center.lng);
          }}
          className="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-[6px] bg-white/[0.12] px-2.5 text-[12px] text-white outline-none hover:bg-white/[0.18] focus-visible:ring-2 focus-visible:ring-mac-blue"
          data-testid="map-picker-center"
        >
          <Crosshair size={13} aria-hidden="true" /> Utiliser le centre
        </button>
        {onRadiusChange && (
          <label className="col-span-3 flex flex-col gap-1">
            Rayon (km)
            <input
              type="number"
              step="0.1"
              min={0.1}
              max={5000}
              value={radiusKm ?? ""}
              onChange={(event) => {
                const n = Number(event.target.value);
                if (!Number.isNaN(n) && event.target.value !== "") onRadiusChange(clamp(n, 0.1, 5000));
              }}
              className={FIELD}
              data-testid="map-picker-radius"
            />
          </label>
        )}
      </div>
    </div>
  );
}

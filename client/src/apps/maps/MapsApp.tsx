import { createElement, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ExternalLink, Layers, MapPin, Search } from "lucide-react";
import { cn } from "@/components/ui";
import { useFetch } from "@/hooks/useFetch";
import { usePrefersReducedMotion } from "@/hooks/usePrefersReducedMotion";
import { assetUrl } from "@/lib/api";
import { linkLabel, openUrl } from "@/lib/openUrl";
import { SidebarHeading } from "../shared/MacSidebar";
import { CATEGORY_LABELS, OSM_ATTRIBUTION, PLACES_PATH, emitGeoMoveEnd, type Place, type PlaceCategory } from "./geo";
import { MapControls } from "./MapControls";
import { LngLatBounds, MAP_STYLE_IDS, MapLibreMap, Marker, Popup, loadMapStyle, type MapStyleId } from "./maplibre";
import { PlacePin } from "./PlacePin";
import { categoryIcon } from "./placeIcons";

const CATEGORIES: PlaceCategory[] = ["home", "work", "experience", "education", "other"];
const STYLE_LABELS: Record<MapStyleId, string> = { standard: "Standard", light: "Clair", dark: "Sombre" };
/** Vue initiale sans repère : France métropolitaine. */
const DEFAULT_VIEW = { center: [2.4, 46.6] as [number, number], zoom: 4.6 };

type Filter = "all" | PlaceCategory;

function SidebarButton({
  active,
  onClick,
  children,
  testId,
  label,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
  testId?: string;
  label?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      aria-label={label}
      data-testid={testId}
      className={cn(
        "flex min-h-[26px] w-full cursor-pointer items-center gap-2 rounded-[6px] px-2 py-1 text-left text-[13px] outline-none focus-visible:ring-2 focus-visible:ring-mac-blue/70",
        active ? "bg-white/[0.13] text-white" : "text-white/85 hover:bg-white/[0.06]",
      )}
    >
      {children}
    </button>
  );
}

export default function MapsApp() {
  const reducedMotion = usePrefersReducedMotion();
  const { data, error } = useFetch<{ items: Place[] }>(PLACES_PATH, { auth: false });
  const places = useMemo(() => data?.items ?? [], [data]);

  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [styleId, setStyleId] = useState<MapStyleId>("standard");
  const [map, setMap] = useState<MapLibreMap | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const popupNode = useMemo(() => document.createElement("div"), []);
  const popupRef = useRef<Popup | null>(null);
  const fittedRef = useRef(false);

  const visible = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase("fr");
    return places.filter(
      (place) =>
        (filter === "all" || place.category === filter) &&
        (!needle || `${place.title} ${place.description}`.toLocaleLowerCase("fr").includes(needle)),
    );
  }, [places, filter, query]);
  /** Un nœud DOM par repère visible : support de l'épingle MapLibre, contenu React rendu par portail. */
  const pinNodes = useMemo(
    () => new Map(visible.map((place) => [place.id, document.createElement("div")] as const)),
    [visible],
  );
  const selected = visible.find((place) => place.id === selectedId) ?? null;

  // Carte créée à l'ouverture de l'app (les tuiles ne sont demandées qu'à ce moment-là).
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
        center: DEFAULT_VIEW.center,
        zoom: DEFAULT_VIEW.zoom,
        attributionControl: { compact: false, customAttribution: OSM_ATTRIBUTION },
        fadeDuration: reducedMotion ? 0 : 300,
      });
      map.getCanvas().setAttribute("aria-label", "Carte interactive. Flèches pour se déplacer, + et − pour zoomer.");
      map.on("moveend", () => {
        const center = map.getCenter();
        emitGeoMoveEnd({ app: "maps", lat: center.lat, lng: center.lng, zoom: map.getZoom() });
        // Repères de test (QA) : dernier centre et zoom émis.
        Object.assign(container.dataset, {
          lat: center.lat.toFixed(5),
          lng: center.lng.toFixed(5),
          zoom: map.getZoom().toFixed(2),
        });
      });
      instance = map;
      setMap(map);
    };
    void create();
    return () => {
      cancelled = true;
      instance?.remove();
      setMap(null);
    };
    // La préférence de mouvement n'est lue qu'à la création.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const appliedStyleRef = useRef<MapStyleId>("standard");
  useEffect(() => {
    if (!map || appliedStyleRef.current === styleId) return;
    appliedStyleRef.current = styleId;
    const apply = async () => {
      const style = await loadMapStyle(styleId);
      if (appliedStyleRef.current === styleId) map.setStyle(style);
    };
    void apply();
  }, [map, styleId]);

  // Une épingle DOM par repère visible ; le contenu React y est rendu par portail.
  useEffect(() => {
    if (!map) return;
    const markers = visible.map((place) => {
      const element = pinNodes.get(place.id) ?? document.createElement("div");
      return new Marker({ element, anchor: "bottom" }).setLngLat([place.lng, place.lat]).addTo(map);
    });
    if (!fittedRef.current && visible.length > 0) {
      fittedRef.current = true;
      if (visible.length === 1) {
        map.jumpTo({ center: [visible[0].lng, visible[0].lat], zoom: 11 });
      } else {
        const bounds = new LngLatBounds();
        for (const place of visible) bounds.extend([place.lng, place.lat]);
        map.fitBounds(bounds, { padding: 80, maxZoom: 12, duration: 0 });
      }
    }
    return () => {
      for (const marker of markers) marker.remove();
    };
  }, [map, visible, pinNodes]);

  // Bulle d'information du repère sélectionné.
  useEffect(() => {
    popupRef.current?.remove();
    popupRef.current = null;
    if (!map || !selected) return;
    const popup = new Popup({ offset: 38, closeButton: false, maxWidth: "280px", focusAfterOpen: false })
      .setLngLat([selected.lng, selected.lat])
      .setDOMContent(popupNode)
      .addTo(map);
    popup.on("close", () => setSelectedId((id) => (id === selected.id ? null : id)));
    popupRef.current = popup;
    return () => {
      popup.remove();
    };
  }, [map, selected, popupNode]);

  const focusPlace = (place: Place) => {
    setSelectedId(place.id);
    map?.flyTo({
      center: [place.lng, place.lat],
      zoom: Math.max(map.getZoom(), 12),
      essential: !reducedMotion,
      duration: reducedMotion ? 0 : 1200,
    });
  };

  const counts = useMemo(() => {
    const result: Record<Filter, number> = {
      all: places.length,
      home: 0,
      work: 0,
      experience: 0,
      education: 0,
      other: 0,
    };
    for (const place of places) result[place.category] += 1;
    return result;
  }, [places]);

  return (
    <div className="@container h-full" data-testid="maps-app">
      <div className="grid h-full grid-cols-1 @[600px]:grid-cols-[240px_minmax(0,1fr)]">
        <aside
          className="hidden min-h-0 flex-col gap-1 overflow-y-auto px-2.5 pt-1 pb-3 @[600px]:flex"
          aria-label="Repères"
        >
          <label className="relative mb-2 block">
            <span className="sr-only">Rechercher dans les repères</span>
            <Search
              size={13}
              className="pointer-events-none absolute top-1/2 left-2 -translate-y-1/2 text-white/50"
              aria-hidden="true"
            />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Rechercher"
              data-testid="maps-search"
              className="h-7 w-full rounded-[7px] bg-white/[0.08] pr-2 pl-7 text-[13px] text-white placeholder:text-white/45 outline-none ring-1 ring-white/[0.06] focus-visible:ring-2 focus-visible:ring-mac-blue"
            />
          </label>
          <SidebarHeading>Catégories</SidebarHeading>
          <SidebarButton active={filter === "all"} onClick={() => setFilter("all")} testId="maps-filter-all">
            <MapPin size={14} className="text-[#ff453a]" aria-hidden="true" />
            <span className="flex-1">Tous les repères</span>
            <span className="text-[11.5px] text-white/60 tabular-nums">{counts.all}</span>
          </SidebarButton>
          {CATEGORIES.filter((category) => counts[category] > 0).map((category) => {
            return (
              <SidebarButton
                key={category}
                active={filter === category}
                onClick={() => setFilter(category)}
                testId={`maps-filter-${category}`}
              >
                {createElement(categoryIcon(category), {
                  size: 14,
                  className: "text-accent-soft",
                  "aria-hidden": true,
                })}
                <span className="flex-1">{CATEGORY_LABELS[category]}</span>
                <span className="text-[11.5px] text-white/60 tabular-nums">{counts[category]}</span>
              </SidebarButton>
            );
          })}
          <SidebarHeading>Lieux</SidebarHeading>
          {error && <p className="px-2 text-[12px] text-white/60">Impossible de charger les repères.</p>}
          {!error && data && visible.length === 0 && <p className="px-2 text-[12px] text-white/60">Aucun repère.</p>}
          <ul className="flex flex-col gap-0.5">
            {visible.map((place) => (
              <li key={place.id}>
                <SidebarButton active={place.id === selectedId} onClick={() => focusPlace(place)} testId="maps-place">
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ background: place.color }}
                    aria-hidden="true"
                  />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate">{place.title}</span>
                    <span className="truncate text-[11px] text-white/65">{CATEGORY_LABELS[place.category]}</span>
                  </span>
                </SidebarButton>
              </li>
            ))}
          </ul>
        </aside>

        <section className="mac-map relative min-h-0 overflow-hidden bg-[#1c1c1e]" aria-label="Carte">
          <div className="absolute inset-0">
            <div ref={containerRef} className="h-full w-full" data-testid="maps-canvas" />
          </div>
          <div
            data-theme="dark"
            role="radiogroup"
            aria-label="Type de carte"
            className="absolute top-3 right-3 flex gap-0.5 rounded-[8px] bg-[rgb(48_48_50/0.82)] p-0.5 shadow-[0_2px_10px_rgb(0_0_0/0.35)] ring-1 ring-white/10 backdrop-blur-xl"
          >
            <Layers size={14} className="mx-1.5 self-center text-white/60" aria-hidden="true" />
            {MAP_STYLE_IDS.map((id) => (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={styleId === id}
                onClick={() => setStyleId(id)}
                data-testid={`maps-style-${id}`}
                className={cn(
                  "h-6 cursor-pointer rounded-[6px] px-2.5 text-[12px] font-medium outline-none focus-visible:ring-2 focus-visible:ring-mac-blue",
                  styleId === id ? "bg-white/20 text-white shadow-sm" : "text-white/75 hover:text-white",
                )}
              >
                {STYLE_LABELS[id]}
              </button>
            ))}
          </div>
          <div data-theme="dark" className="absolute right-3 bottom-8">
            <MapControls map={map} testIdPrefix="maps" />
          </div>
        </section>
      </div>

      {visible.map((place) => {
        const node = pinNodes.get(place.id);
        return node
          ? createPortal(
              <PlacePin place={place} selected={place.id === selectedId} onSelect={() => setSelectedId(place.id)} />,
              node,
              `pin-${place.id}`,
            )
          : null;
      })}

      {selected &&
        createPortal(
          <div className="w-[260px] overflow-hidden" data-testid="maps-popup" data-theme="dark">
            {selected.imageUrl && (
              <img src={assetUrl(selected.imageUrl)} alt="" className="h-28 w-full object-cover" loading="lazy" />
            )}
            <div className="px-3.5 pt-2.5 pb-3">
              <p className="text-[14px] font-semibold text-white">{selected.title}</p>
              <p className="text-[11.5px] text-white/60">{CATEGORY_LABELS[selected.category]}</p>
              {selected.description && (
                <p className="mt-1.5 max-h-28 overflow-y-auto text-[12.5px] leading-snug whitespace-pre-line text-white/80">
                  {selected.description}
                </p>
              )}
              {selected.url && (
                <button
                  type="button"
                  onClick={() => selected.url && openUrl(selected.url)}
                  aria-label={linkLabel("Ouvrir le lien", selected.url)}
                  className="mt-2.5 inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-[6px] bg-mac-accent px-3 text-[12.5px] font-medium text-white outline-none focus-visible:ring-2 focus-visible:ring-white"
                >
                  <ExternalLink size={13} aria-hidden="true" /> Ouvrir le lien
                </button>
              )}
            </div>
          </div>,
          popupNode,
        )}
    </div>
  );
}

import { useEffect, useState } from "react";
import type { Map as MapLibreMap } from "maplibre-gl";
import { Minus, Plus } from "lucide-react";
import { cn } from "@/components/ui";

const PILL =
  "flex flex-col overflow-hidden rounded-[8px] bg-[rgb(48_48_50/0.82)] shadow-[0_2px_10px_rgb(0_0_0/0.35)] ring-1 ring-white/10 backdrop-blur-xl";
const BTN =
  "grid h-8 w-8 cursor-pointer place-items-center text-white/80 outline-none hover:bg-white/10 hover:text-white focus-visible:bg-white/15 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-mac-blue";

/** Commandes de carte façon Plans (macOS) : boussole (retour au nord) et zoom, en bas à droite. */
export function MapControls({
  map,
  className,
  testIdPrefix,
}: {
  map: MapLibreMap | null;
  className?: string;
  testIdPrefix: string;
}) {
  const [bearing, setBearing] = useState(0);
  useEffect(() => {
    if (!map) return;
    const update = () => setBearing(map.getBearing());
    map.on("rotate", update);
    return () => {
      map.off("rotate", update);
    };
  }, [map]);

  return (
    <div data-theme="dark" className={cn("pointer-events-auto flex flex-col items-center gap-2", className)}>
      <div className={PILL}>
        <button
          type="button"
          className={BTN}
          aria-label="Orienter vers le nord"
          title="Orienter vers le nord"
          data-testid={`${testIdPrefix}-compass`}
          onClick={() => map?.easeTo({ bearing: 0, pitch: 0 })}
        >
          <svg
            viewBox="0 0 24 24"
            width="22"
            height="22"
            aria-hidden="true"
            style={{ transform: `rotate(${-bearing}deg)` }}
          >
            <circle cx="12" cy="12" r="10.5" fill="none" stroke="currentColor" strokeOpacity="0.35" />
            <path d="M12 3.5 15 12H9z" fill="#ff453a" />
            <path d="M12 20.5 9 12h6z" fill="currentColor" fillOpacity="0.7" />
          </svg>
        </button>
      </div>
      <div className={PILL}>
        <button
          type="button"
          className={BTN}
          aria-label="Zoom avant"
          title="Zoom avant"
          data-testid={`${testIdPrefix}-zoom-in`}
          onClick={() => map?.zoomIn()}
        >
          <Plus size={16} strokeWidth={2.2} aria-hidden="true" />
        </button>
        <span className="mx-1.5 h-px bg-white/15" aria-hidden="true" />
        <button
          type="button"
          className={BTN}
          aria-label="Zoom arrière"
          title="Zoom arrière"
          data-testid={`${testIdPrefix}-zoom-out`}
          onClick={() => map?.zoomOut()}
        >
          <Minus size={16} strokeWidth={2.2} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

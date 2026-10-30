import type { ReactNode } from "react";
import type { Map as MapLibreMap } from "maplibre-gl";
import { ChevronsDown, ChevronsUp, Mountain, RotateCcw, RotateCw } from "lucide-react";
import { cn } from "@/components/ui";
import type { Imagery } from "./earthStyle";

const PILL =
  "flex flex-col overflow-hidden rounded-[8px] bg-[rgb(48_48_50/0.82)] shadow-[0_2px_10px_rgb(0_0_0/0.35)] ring-1 ring-white/10 backdrop-blur-xl";
const BTN =
  "grid h-8 w-8 cursor-pointer place-items-center text-white/80 outline-none hover:bg-white/10 hover:text-white focus-visible:bg-white/15 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-mac-blue disabled:cursor-default disabled:opacity-35";
const MAX_PITCH = 85;

function Btn({
  label,
  onClick,
  testId,
  children,
  pressed,
  disabled,
}: {
  label: string;
  onClick: () => void;
  testId: string;
  children: ReactNode;
  pressed?: boolean;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      disabled={disabled}
      data-testid={testId}
      className={cn(BTN, pressed && "bg-mac-accent text-white hover:bg-mac-accent")}
    >
      {children}
    </button>
  );
}

/** Relief : activation (ombrage + `terrain`), inclinaison (≤ 85°) et rotation ; les gestes à deux doigts restent actifs. */
export function ReliefControls({
  map,
  relief,
  onReliefChange,
  exaggeration,
  onExaggerationChange,
}: {
  map: MapLibreMap | null;
  relief: boolean;
  onReliefChange: (on: boolean) => void;
  exaggeration: number;
  onExaggerationChange: (value: number) => void;
}) {
  const tilt = (delta: number) => {
    if (!map) return;
    map.easeTo({ pitch: Math.min(MAX_PITCH, Math.max(0, map.getPitch() + delta)) });
  };
  const rotate = (delta: number) => map?.easeTo({ bearing: map.getBearing() + delta });
  return (
    <div data-theme="dark" className="flex flex-col items-center gap-2">
      <div className={PILL}>
        <Btn label="Relief en 3D" pressed={relief} onClick={() => onReliefChange(!relief)} testId="earth-relief">
          <Mountain size={15} aria-hidden="true" />
        </Btn>
        <label className="sr-only" htmlFor="earth-exaggeration">
          Exagération du relief
        </label>
        <select
          id="earth-exaggeration"
          value={exaggeration}
          disabled={!relief}
          onChange={(event) => onExaggerationChange(Number(event.target.value))}
          title="Exagération du relief"
          className="h-7 w-8 cursor-pointer appearance-none bg-transparent text-center text-[10.5px] font-semibold text-white/85 outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-mac-blue disabled:cursor-default disabled:opacity-40"
          data-testid="earth-exaggeration"
        >
          {[1, 1.5, 2, 3].map((v) => (
            <option key={v} value={v} className="bg-[#2c2c2e]">
              {String(v).replace(".", ",")}×
            </option>
          ))}
        </select>
      </div>
      <div className={PILL}>
        <Btn label="Incliner la vue" onClick={() => tilt(15)} testId="earth-tilt-up">
          <ChevronsUp size={15} aria-hidden="true" />
        </Btn>
        <Btn label="Redresser la vue" onClick={() => tilt(-15)} testId="earth-tilt-down">
          <ChevronsDown size={15} aria-hidden="true" />
        </Btn>
        <Btn label="Pivoter à gauche" onClick={() => rotate(-20)} testId="earth-rotate-left">
          <RotateCcw size={14} aria-hidden="true" />
        </Btn>
        <Btn label="Pivoter à droite" onClick={() => rotate(20)} testId="earth-rotate-right">
          <RotateCw size={14} aria-hidden="true" />
        </Btn>
      </div>
    </div>
  );
}

const IMAGERY_LABELS: Record<Imagery, string> = { satellite: "Satellite", bluemarble: "Blue Marble" };

export function ImageryControl({ value, onChange }: { value: Imagery; onChange: (value: Imagery) => void }) {
  return (
    <div
      data-theme="dark"
      role="radiogroup"
      aria-label="Imagerie"
      className="flex gap-0.5 rounded-[8px] bg-[rgb(48_48_50/0.82)] p-0.5 shadow-[0_2px_10px_rgb(0_0_0/0.35)] ring-1 ring-white/10 backdrop-blur-xl"
    >
      {(Object.keys(IMAGERY_LABELS) as Imagery[]).map((id) => (
        <button
          key={id}
          type="button"
          role="radio"
          aria-checked={value === id}
          onClick={() => onChange(id)}
          data-testid={`earth-imagery-${id}`}
          className={cn(
            "h-6 cursor-pointer rounded-[6px] px-2.5 text-[12px] font-medium outline-none focus-visible:ring-2 focus-visible:ring-mac-blue",
            value === id ? "bg-white/20 text-white shadow-sm" : "text-white/75 hover:text-white",
          )}
        >
          {IMAGERY_LABELS[id]}
        </button>
      ))}
    </div>
  );
}

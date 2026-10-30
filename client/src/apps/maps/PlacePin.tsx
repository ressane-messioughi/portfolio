import { createElement } from "react";
import type { Place } from "./geo";
import { CATEGORY_LABELS } from "./geo";
import { placeIcon } from "./placeIcons";

/** Épingle façon Plans : pastille colorée avec icône blanche et pointe. */
export function PlacePin({ place, selected, onSelect }: { place: Place; selected: boolean; onSelect: () => void }) {
  return (
    <button
      type="button"
      onClick={(event) => {
        event.stopPropagation();
        onSelect();
      }}
      aria-label={`${place.title} (${CATEGORY_LABELS[place.category]})`}
      aria-pressed={selected}
      data-testid="maps-pin"
      data-id={place.id}
      className="group flex cursor-pointer flex-col items-center outline-none"
    >
      <span
        className="grid place-items-center rounded-full text-white shadow-[0_2px_6px_rgb(0_0_0/0.45)] ring-2 ring-white transition-transform group-focus-visible:ring-mac-blue motion-safe:group-hover:scale-110"
        style={{ background: place.color, width: selected ? 34 : 28, height: selected ? 34 : 28 }}
      >
        {createElement(placeIcon(place.icon, place.category), {
          size: selected ? 18 : 15,
          strokeWidth: 2.2,
          "aria-hidden": true,
        })}
      </span>
      <span
        aria-hidden="true"
        className="-mt-[3px] h-0 w-0 border-x-[5px] border-t-[7px] border-x-transparent"
        style={{ borderTopColor: "white" }}
      />
    </button>
  );
}

import { Check } from "lucide-react";
import { ACCENT_COLORS, type AccentColor } from "@/api/types";
import { cn } from "@/components/ui";

/** Couleurs des pastilles (teinte vive sombre, PLAN §1 octies) et libellés des Réglages macOS. */
const SWATCHES: Record<AccentColor, { color: string; label: string }> = {
  orange: { color: "#ff9f0a", label: "Orange" },
  blue: { color: "#0a84ff", label: "Bleu" },
  purple: { color: "#bf5af2", label: "Violet" },
  pink: { color: "#ff375f", label: "Rose" },
  red: { color: "#ff453a", label: "Rouge" },
  yellow: { color: "#ffd60a", label: "Jaune" },
  green: { color: "#32d74b", label: "Vert" },
  graphite: { color: "#98989d", label: "Graphite" },
};

/** Sélecteur de couleur d'accent (F48) : 8 pastilles façon Réglages Système > Apparence, groupe radio au clavier. */
export function AccentPicker({
  value,
  disabled,
  onChange,
}: {
  value: AccentColor;
  disabled?: boolean;
  onChange: (accent: AccentColor) => void;
}) {
  const current = SWATCHES[value];
  return (
    <div className="flex flex-wrap items-center gap-3 p-3.5">
      <div
        role="radiogroup"
        aria-label="Couleur d'accent"
        className="flex flex-wrap gap-2.5"
        data-testid="accent-picker"
      >
        {ACCENT_COLORS.map((accent) => {
          const selected = accent === value;
          return (
            <button
              key={accent}
              type="button"
              role="radio"
              aria-checked={selected}
              aria-label={SWATCHES[accent].label}
              title={SWATCHES[accent].label}
              // Jamais `disabled` pendant l'enregistrement : le focus clavier serait perdu (aria-disabled à la place).
              aria-disabled={disabled || undefined}
              tabIndex={selected ? 0 : -1}
              onClick={() => !disabled && onChange(accent)}
              onKeyDown={(event) => {
                const step =
                  event.key === "ArrowRight" || event.key === "ArrowDown"
                    ? 1
                    : event.key === "ArrowLeft" || event.key === "ArrowUp"
                      ? -1
                      : 0;
                if (!step) return;
                event.preventDefault();
                if (disabled) return;
                const index = ACCENT_COLORS.indexOf(value);
                const next = ACCENT_COLORS[(index + step + ACCENT_COLORS.length) % ACCENT_COLORS.length];
                onChange(next);
                requestAnimationFrame(() =>
                  document.querySelector<HTMLButtonElement>(`[data-testid="accent-${next}"]`)?.focus(),
                );
              }}
              data-testid={`accent-${accent}`}
              className={cn(
                "grid h-[22px] w-[22px] place-items-center rounded-full shadow-[inset_0_0_0_0.5px_rgb(0_0_0/0.25)] outline-none aria-disabled:opacity-60",
                "focus-visible:ring-[3px] focus-visible:ring-white/80 focus-visible:ring-offset-2 focus-visible:ring-offset-[#1e1e1e]",
                selected && "ring-2 ring-white/70 ring-offset-2 ring-offset-[#1e1e1e]",
              )}
              style={{ background: SWATCHES[accent].color }}
            >
              {selected && (
                <Check
                  size={12}
                  strokeWidth={3.2}
                  aria-hidden="true"
                  className={accent === "yellow" ? "text-[#1d1d1f]" : "text-[#fff]"}
                />
              )}
            </button>
          );
        })}
      </div>
      <span className="text-[12.5px] text-white/70" aria-live="polite">
        {current.label}
      </span>
    </div>
  );
}

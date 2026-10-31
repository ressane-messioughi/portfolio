import { useState } from "react";
import { Star } from "lucide-react";
import { cn } from "@/components/ui";

/** Note en étoiles (1 à 5) : lecture seule, ou choix au clic / aux flèches quand `onChange` est fourni. */
export function Stars({
  value,
  onChange,
  size = 14,
  className,
}: {
  value: number | null;
  onChange?: (next: number) => void;
  size?: number;
  className?: string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const shown = hover ?? value ?? 0;
  if (!onChange) {
    if (!value) return null;
    return (
      <span className={cn("inline-flex gap-0.5 text-[#ff9f0a]", className)} role="img" aria-label={`${value} sur 5`}>
        {[1, 2, 3, 4, 5].map((n) => (
          <Star key={n} size={size} fill={n <= value ? "currentColor" : "none"} strokeWidth={1.6} aria-hidden="true" />
        ))}
      </span>
    );
  }
  return (
    <span
      className={cn("inline-flex gap-1", className)}
      role="radiogroup"
      aria-label="Note"
      onMouseLeave={() => setHover(null)}
    >
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          role="radio"
          aria-checked={value === n}
          aria-label={`${n} étoile${n > 1 ? "s" : ""}`}
          tabIndex={value === n || (!value && n === 1) ? 0 : -1}
          onMouseEnter={() => setHover(n)}
          onClick={() => onChange(n)}
          onKeyDown={(e) => {
            if (e.key === "ArrowRight" || e.key === "ArrowUp") onChange(Math.min(5, (value ?? 0) + 1));
            if (e.key === "ArrowLeft" || e.key === "ArrowDown") onChange(Math.max(1, (value ?? 2) - 1));
          }}
          className={cn(
            "rounded-[4px] transition-transform hover:scale-110 focus-visible:outline-2 focus-visible:outline-[#ff9f0a]",
            n <= shown ? "text-[#ff9f0a]" : "text-white/30",
          )}
          data-testid={`stars-${n}`}
        >
          <Star size={size} fill={n <= shown ? "currentColor" : "none"} strokeWidth={1.6} aria-hidden="true" />
        </button>
      ))}
    </span>
  );
}

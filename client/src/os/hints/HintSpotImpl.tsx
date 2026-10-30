import { useEffect, useId, useRef, useState } from "react";
import type { HintLocation } from "@/api/v111";
import { cn } from "@/components/ui";
import { useAfterLoad } from "@/hooks/useAfterLoad";
import { useHintsAt, useHintsStore } from "./store";

/**
 * Indices discrets d'un emplacement (F64) : petit glyphe portant la valeur, accessible au clavier ; l'activer affiche
 * le texte et marque l'indice trouvé (`fib_found`). Jamais dans la barre de menus ni dans le Terminal.
 */
export function HintSpot({
  location,
  className,
  placement = "up",
}: {
  location: Exclude<HintLocation, "terminal">;
  className?: string;
  /** Sens d'ouverture de la bulle (vers le bas en haut d'une fenêtre, qui rogne son contenu). */
  placement?: "up" | "down";
}) {
  const hints = useHintsAt(location);
  const found = useHintsStore((s) => s.found);
  const all = useHintsStore((s) => s.items);
  const total = all.length;
  const foundCount = all.filter((h) => found.includes(h.id)).length;
  const markFound = useHintsStore((s) => s.markFound);
  const load = useHintsStore((s) => s.load);
  const [open, setOpen] = useState<number | null>(null);
  const popoverId = useId();
  const rootRef = useRef<HTMLDivElement>(null);

  // Chargé après l'affichage (aucune requête au premier rendu).
  const afterLoad = useAfterLoad();
  useEffect(() => {
    if (afterLoad) void load();
  }, [afterLoad, load]);

  useEffect(() => {
    if (open === null) return;
    const close = (event: Event) => {
      if (event instanceof KeyboardEvent ? event.key === "Escape" : !rootRef.current?.contains(event.target as Node))
        setOpen(null);
    };
    window.addEventListener("keydown", close);
    window.addEventListener("pointerdown", close);
    return () => {
      window.removeEventListener("keydown", close);
      window.removeEventListener("pointerdown", close);
    };
  }, [open]);

  if (hints.length === 0) return null;
  return (
    <div
      ref={rootRef}
      className={cn("pointer-events-auto flex gap-1.5", className)}
      data-testid={`hint-spot-${location}`}
    >
      {hints.map((hint) => {
        const isFound = found.includes(hint.id);
        const shown = open === hint.id;
        return (
          <div key={hint.id} className="relative">
            <button
              type="button"
              aria-label={`Indice caché : ${hint.value}`}
              aria-expanded={shown}
              aria-controls={shown ? popoverId : undefined}
              data-testid="hint-glyph"
              data-found={isFound ? "true" : "false"}
              onClick={(event) => {
                event.stopPropagation();
                setOpen(shown ? null : hint.id);
                markFound(hint.id);
              }}
              className={cn(
                "grid h-[18px] min-w-[18px] place-items-center rounded-full px-1 text-[9.5px] leading-none font-semibold tabular-nums outline-none transition-opacity duration-150 focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-mac-blue/80",
                isFound
                  ? "bg-[#ffd60a]/80 text-[#3a2a00] opacity-70 hover:opacity-100"
                  : "bg-white/15 text-white/80 opacity-35 shadow-[inset_0_0_0_0.5px_rgb(255_255_255/0.3)] hover:opacity-100",
              )}
            >
              {hint.value}
            </button>
            {shown && (
              <div
                id={popoverId}
                role="status"
                data-testid="hint-popover"
                className={cn(
                  "glass-strong absolute right-0 z-50 w-[220px] rounded-[10px] p-2.5 text-left text-[12px] leading-snug text-white/90 shadow-menu",
                  placement === "up" ? "bottom-full mb-2" : "top-full mt-2",
                )}
              >
                <p className="mb-1 text-[11px] font-semibold text-[#ffd60a]">
                  Indice {hint.index} · {hint.value}
                </p>
                <p className="whitespace-pre-line">{hint.text}</p>
                <p className="mt-1.5 text-[10.5px] text-white/55" data-testid="hint-progress">
                  {foundCount} / {total} trouvés
                </p>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

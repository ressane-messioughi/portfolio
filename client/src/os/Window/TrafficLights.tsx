import { useCallback, useEffect, useRef, useState } from "react";
import { cn } from "@/components/ui";
import { TileMenu, type TileChoice } from "./TileMenu";

type TrafficLightsProps = {
  active: boolean;
  onClose: () => void;
  onMinimize: () => void;
  onMaximize: () => void;
  maximized: boolean;
  canMinimize?: boolean;
  canMaximize?: boolean;
  /** v1.11 : menu de placement au survol du bouton vert. */
  onTile?: (choice: TileChoice) => void;
};

const base =
  "no-drag grid h-3 w-3 place-items-center rounded-full outline-none transition-colors duration-75 disabled:opacity-40 focus-visible:ring-2 focus-visible:ring-mac-blue/70";

/** Couleurs actives (bordure interne plus sombre comme sous macOS) ; gris quand la fenêtre est inactive. */
const colors = {
  close: "bg-[#ff5f57] shadow-[inset_0_0_0_0.5px_#e0443e]",
  min: "bg-[#febc2e] shadow-[inset_0_0_0_0.5px_#dea123]",
  max: "bg-[#28c840] shadow-[inset_0_0_0_0.5px_#1aab29]",
  idle: "bg-mac-traffic-idle shadow-[inset_0_0_0_0.5px_rgb(255_255_255/0.08)]",
};

const glyph = "opacity-0 group-hover/lights:opacity-100 group-focus-within/lights:opacity-100";

/** Feux tricolores macOS (12 px) : symboles au survol du groupe, gris si la fenêtre est inactive. */
export function TrafficLights({
  active,
  onClose,
  onMinimize,
  onMaximize,
  maximized,
  canMinimize = true,
  canMaximize = true,
  onTile,
}: TrafficLightsProps) {
  const maxRef = useRef<HTMLButtonElement>(null);
  const [menuAt, setMenuAt] = useState<DOMRect | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const clear = () => window.clearTimeout(timer.current);
  const openSoon = () => {
    if (!onTile || !canMaximize) return;
    clear();
    timer.current = window.setTimeout(() => {
      if (maxRef.current) setMenuAt(maxRef.current.getBoundingClientRect());
    }, 550);
  };
  const closeSoon = () => {
    clear();
    timer.current = window.setTimeout(() => setMenuAt(null), 220);
  };
  const closeNow = useCallback(() => {
    clear();
    setMenuAt(null);
  }, []);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  return (
    <div
      className="traffic-lights no-drag group/lights flex items-center gap-2"
      data-active={active ? "true" : "false"}
      onDoubleClick={(event) => event.stopPropagation()}
    >
      <button
        type="button"
        aria-label="Fermer"
        data-testid="window-close"
        onClick={onClose}
        className={cn(base, active ? colors.close : colors.idle, "group-hover/lights:bg-[#ff5f57]")}
      >
        <svg viewBox="0 0 12 12" className={cn("h-3 w-3", glyph)} aria-hidden="true">
          <path d="m3.8 3.8 4.4 4.4m0-4.4L3.8 8.2" stroke="#4d0000" strokeWidth="1.25" strokeLinecap="round" />
        </svg>
      </button>
      <button
        type="button"
        aria-label="Réduire"
        data-testid="window-minimize"
        onClick={onMinimize}
        disabled={!canMinimize}
        className={cn(base, active ? colors.min : colors.idle, canMinimize && "group-hover/lights:bg-[#febc2e]")}
      >
        <svg viewBox="0 0 12 12" className={cn("h-3 w-3", glyph)} aria-hidden="true">
          <path d="M3.2 6h5.6" stroke="#985700" strokeWidth="1.35" strokeLinecap="round" />
        </svg>
      </button>
      <button
        type="button"
        aria-label={maximized ? "Restaurer la taille" : "Agrandir"}
        aria-pressed={maximized}
        data-testid="window-maximize"
        ref={maxRef}
        onClick={() => {
          closeNow();
          onMaximize();
        }}
        onPointerEnter={openSoon}
        onPointerLeave={closeSoon}
        disabled={!canMaximize}
        className={cn(base, active ? colors.max : colors.idle, canMaximize && "group-hover/lights:bg-[#28c840]")}
      >
        <svg viewBox="0 0 12 12" className={cn("h-3 w-3", glyph)} aria-hidden="true">
          {maximized ? (
            <path d="M6.3 2.9v2.8h2.8ZM5.7 9.1V6.3H2.9Z" fill="#006500" />
          ) : (
            <path d="M3.4 4.6v4h4ZM8.6 7.4v-4h-4Z" fill="#006500" />
          )}
        </svg>
      </button>
      {menuAt && onTile && (
        <TileMenu
          anchor={menuAt}
          onChoose={onTile}
          onClose={closeNow}
          onPointerEnter={clear}
          onPointerLeave={closeSoon}
        />
      )}
    </div>
  );
}

import { useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { TileLayout } from "@/store/windows";

export type TileChoice = TileLayout | "fullscreen";

/** Pictogramme : écran avec la zone occupée en plein. */
function TileGlyph({ area }: { area: [number, number, number, number] }) {
  const [x, y, w, h] = area;
  return (
    <svg viewBox="0 0 24 16" className="h-4 w-6" aria-hidden="true">
      <rect x="0.75" y="0.75" width="22.5" height="14.5" rx="2.5" fill="none" stroke="currentColor" strokeWidth="1.2" />
      <rect x={2 + x * 20} y={2 + y * 12} width={w * 20} height={h * 12} rx="1.2" fill="currentColor" />
    </svg>
  );
}

const MOVE: [TileLayout, string, [number, number, number, number]][] = [
  ["left", "Placer à gauche", [0, 0, 0.5, 1]],
  ["right", "Placer à droite", [0.5, 0, 0.5, 1]],
  ["top", "Placer en haut", [0, 0, 1, 0.5]],
  ["bottom", "Placer en bas", [0, 0.5, 1, 0.5]],
];
const ARRANGE: [TileLayout, string, [number, number, number, number]][] = [
  ["fill", "Remplir", [0, 0, 1, 1]],
  ["top-left", "Quart haut gauche", [0, 0, 0.5, 0.5]],
  ["top-right", "Quart haut droite", [0.5, 0, 0.5, 0.5]],
  ["bottom-left", "Quart bas gauche", [0, 0.5, 0.5, 0.5]],
  ["bottom-right", "Quart bas droite", [0.5, 0.5, 0.5, 0.5]],
];

function Item({
  label,
  testId,
  onSelect,
  children,
}: {
  label: string;
  testId: string;
  onSelect: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      aria-label={label}
      title={label}
      data-testid={testId}
      onClick={onSelect}
      className="grid h-8 w-9 place-items-center rounded-[6px] text-white/80 outline-none hover:bg-mac-accent hover:text-white focus-visible:bg-mac-accent focus-visible:text-white"
    >
      {children}
    </button>
  );
}

/**
 * Menu du bouton vert façon Sequoia (survol) : plein écran, déplacer et redimensionner (moitiés), remplir et
 * organiser (remplir, quarts). Rendu en portail (la fenêtre rogne son contenu), positionné sous le bouton.
 */
export function TileMenu({
  anchor,
  onChoose,
  onClose,
  onPointerEnter,
  onPointerLeave,
}: {
  anchor: DOMRect;
  onChoose: (choice: TileChoice) => void;
  onClose: () => void;
  onPointerEnter: () => void;
  onPointerLeave: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  const choose = (choice: TileChoice) => {
    onChoose(choice);
    onClose();
  };
  return createPortal(
    <div
      ref={ref}
      role="menu"
      aria-label="Placement de la fenêtre"
      data-testid="window-tile-menu"
      onPointerEnter={onPointerEnter}
      onPointerLeave={onPointerLeave}
      className="glass-strong fixed z-[9500] w-[212px] rounded-[10px] p-1.5 text-[12px] text-white/85 shadow-menu"
      style={{ left: Math.max(4, anchor.left - 8), top: anchor.bottom + 6 }}
    >
      <button
        type="button"
        role="menuitem"
        data-testid="tile-fullscreen"
        onClick={() => choose("fullscreen")}
        className="flex h-7 w-full items-center rounded-[5px] px-2 text-left outline-none hover:bg-mac-accent hover:text-white focus-visible:bg-mac-accent focus-visible:text-white"
      >
        Plein écran
      </button>
      <div className="my-1 h-px bg-white/10" role="separator" />
      <p className="px-2 pt-0.5 pb-1 text-[11px] text-white/55">Déplacer et redimensionner</p>
      <div className="flex gap-0.5 px-1">
        {MOVE.map(([layout, label, area]) => (
          <Item key={layout} label={label} testId={`tile-${layout}`} onSelect={() => choose(layout)}>
            <TileGlyph area={area} />
          </Item>
        ))}
      </div>
      <p className="px-2 pt-1.5 pb-1 text-[11px] text-white/55">Remplir et organiser</p>
      <div className="flex gap-0.5 px-1 pb-0.5">
        {ARRANGE.map(([layout, label, area]) => (
          <Item key={layout} label={label} testId={`tile-${layout}`} onSelect={() => choose(layout)}>
            <TileGlyph area={area} />
          </Item>
        ))}
      </div>
    </div>,
    document.body,
  );
}

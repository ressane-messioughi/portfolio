import type { ReactNode } from "react";
import { cn } from "@/components/ui";

export const TITLEBAR_HEIGHT = 38;
/** Barre d'outils unifiée (Safari) : feux tricolores et outils de l'app sur une seule rangée. */
export const UNIFIED_TOOLBAR_HEIGHT = 52;

/**
 * Barre de titre : feux tricolores, titre centré 13 px. Avec `sidebar`, la partie gauche est transparente
 * pour prolonger la barre latérale translucide jusqu'en haut de la fenêtre (Finder, Réglages Système…).
 */
export function WindowTitleBar({
  title,
  titleId,
  active,
  lights,
  sidebar,
  unified,
  toolbarRef,
  onDoubleClick,
}: {
  title: string;
  /** id du titre, référencé par `aria-labelledby` de la fenêtre. */
  titleId: string;
  active: boolean;
  lights: ReactNode;
  sidebar?: number;
  /** Rangée unifiée : le titre devient invisible (lu par les lecteurs d'écran), l'app remplit `toolbarRef`. */
  unified?: boolean;
  toolbarRef?: (element: HTMLDivElement | null) => void;
  onDoubleClick: () => void;
}) {
  return (
    <div
      className="window-drag-handle relative flex shrink-0 items-center select-none"
      style={{ height: unified ? UNIFIED_TOOLBAR_HEIGHT : TITLEBAR_HEIGHT }}
      onDoubleClick={onDoubleClick}
      data-testid="window-titlebar"
    >
      {sidebar ? (
        <>
          <div aria-hidden="true" className="h-full shrink-0" style={{ width: sidebar }} />
          <div aria-hidden="true" className="h-full flex-1 border-b border-mac-edge bg-mac-toolbar" />
        </>
      ) : (
        <div aria-hidden="true" className="absolute inset-0 border-b border-mac-edge bg-mac-toolbar" />
      )}
      <div className="absolute top-0 left-[13px] flex h-full items-center">{lights}</div>
      {unified && <div ref={toolbarRef} className="absolute inset-y-0 right-0 left-[84px] flex items-center" />}
      <h2
        id={titleId}
        className={cn(
          "pointer-events-none absolute top-1/2 -translate-y-1/2 truncate text-center text-[13px] font-semibold",
          active ? "text-white/[0.86]" : "text-white/60",
          unified && "sr-only",
        )}
        style={sidebar ? { left: sidebar + 16, right: 16 } : { left: 92, right: 92 }}
      >
        {title}
      </h2>
    </div>
  );
}

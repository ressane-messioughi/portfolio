import { useRef, useState, type CSSProperties, type KeyboardEvent, type MouseEvent, type PointerEvent } from "react";
import { updateSettings } from "@/api/settings";
import { toApiError } from "@/lib/api";
import { useAuthStore } from "@/store/auth";
import { useDesktopLayoutStore, type Offset } from "@/store/desktopLayout";
import { useSettingsStore } from "@/store/settings";
import { toast } from "@/store/toasts";

const THRESHOLD = 5;
const STEP = 10;
const BIG_STEP = 40;
const MENUBAR = 28;
const ZERO: Offset = { x: 0, y: 0 };

/** Limite le décalage pour que l'élément reste entièrement visible (sous la barre de menus). */
function clampOffset(element: HTMLElement, current: Offset, next: Offset): Offset {
  const rect = element.getBoundingClientRect();
  const baseLeft = rect.left - current.x;
  const baseTop = rect.top - current.y;
  const maxX = window.innerWidth - rect.width - baseLeft;
  const maxY = window.innerHeight - rect.height - 8 - baseTop;
  return {
    x: Math.round(Math.min(Math.max(next.x, -baseLeft), maxX)),
    y: Math.round(Math.min(Math.max(next.y, MENUBAR - baseTop), maxY)),
  };
}

/**
 * v1.13 : admin connecté → la position d'arrivée est enregistrée dans les réglages (x/y en % de la zone du bureau,
 * comme dans Admin > Bureau) ; visiteur → déplacement en mémoire seulement, perdu au rechargement.
 */
async function persistPosition(id: string, element: HTMLElement): Promise<void> {
  if (!useAuthStore.getState().token) return;
  const rect = element.getBoundingClientRect();
  const round = (v: number) => Math.round(Math.min(100, Math.max(0, v)) * 100) / 100;
  const x = round((rect.left / window.innerWidth) * 100);
  const y = round(((rect.top - MENUBAR) / (window.innerHeight - MENUBAR)) * 100);
  try {
    const next = await updateSettings({ desktop: { items: [{ id, x, y }] } });
    useSettingsStore.getState().setSettings(next);
    useDesktopLayoutStore.getState().setOffset(id, ZERO);
  } catch (err) {
    toast.error("Position non enregistrée", toApiError(err).message);
  }
}

/**
 * Élément déplaçable du bureau : souris et toucher (glisser, seuil de 5 px pour distinguer le clic),
 * clavier (M = mode déplacement, flèches ±10 px, Maj + flèches ±40 px, Entrée valide, Échap annule).
 */
export function useDesktopDrag(id: string, label: string, baseStyle?: CSSProperties) {
  const offset = useDesktopLayoutStore((s) => s.offsets[id] ?? ZERO);
  const moving = useDesktopLayoutStore((s) => s.moving === id);
  const { setOffset, setMoving, announce } = useDesktopLayoutStore.getState();
  const drag = useRef<{ startX: number; startY: number; origin: Offset; active: boolean; pointerId: number } | null>(
    null,
  );
  const suppressClick = useRef(false);
  const [dragging, setDragging] = useState(false);
  const keyboardOrigin = useRef<Offset>(ZERO);

  const onPointerDown = (event: PointerEvent<HTMLElement>) => {
    if (event.button !== 0) return;
    drag.current = {
      startX: event.clientX,
      startY: event.clientY,
      origin: offset,
      active: false,
      pointerId: event.pointerId,
    };
  };

  const onPointerMove = (event: PointerEvent<HTMLElement>) => {
    const state = drag.current;
    if (!state || state.pointerId !== event.pointerId) return;
    const dx = event.clientX - state.startX;
    const dy = event.clientY - state.startY;
    if (!state.active) {
      if (Math.hypot(dx, dy) < THRESHOLD) return;
      state.active = true;
      setDragging(true);
      event.currentTarget.setPointerCapture(event.pointerId);
    }
    const element = event.currentTarget;
    setOffset(
      id,
      clampOffset(element, useDesktopLayoutStore.getState().offsets[id] ?? ZERO, {
        x: state.origin.x + dx,
        y: state.origin.y + dy,
      }),
    );
  };

  const endDrag = (event: PointerEvent<HTMLElement>) => {
    const state = drag.current;
    drag.current = null;
    if (!state?.active) return;
    setDragging(false);
    suppressClick.current = true;
    if (event.currentTarget.hasPointerCapture(event.pointerId))
      event.currentTarget.releasePointerCapture(event.pointerId);
    void persistPosition(id, event.currentTarget);
  };

  // Un glisser ne doit pas ouvrir l'élément (clic ni double-clic).
  const onClickCapture = (event: MouseEvent<HTMLElement>) => {
    if (!suppressClick.current) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.type === "click") suppressClick.current = false;
  };

  /** À appeler en tête du onKeyDown de l'élément ; renvoie true si la touche a été consommée. */
  const handleKey = (event: KeyboardEvent<HTMLElement>): boolean => {
    const element = event.currentTarget.closest<HTMLElement>("[data-desktop-item]") ?? event.currentTarget;
    if (!moving) {
      if (event.key.toLowerCase() !== "m" || event.metaKey || event.ctrlKey || event.altKey) return false;
      event.preventDefault();
      keyboardOrigin.current = offset;
      setMoving(id);
      announce(`Déplacement de ${label} : flèches pour déplacer, Entrée pour valider, Échap pour annuler.`);
      return true;
    }
    const step = event.shiftKey ? BIG_STEP : STEP;
    const delta: Record<string, Offset> = {
      ArrowLeft: { x: -step, y: 0 },
      ArrowRight: { x: step, y: 0 },
      ArrowUp: { x: 0, y: -step },
      ArrowDown: { x: 0, y: step },
    };
    if (delta[event.key]) {
      event.preventDefault();
      setOffset(
        id,
        clampOffset(element, offset, { x: offset.x + delta[event.key].x, y: offset.y + delta[event.key].y }),
      );
      return true;
    }
    if (event.key === "Enter" || event.key === " " || event.key.toLowerCase() === "m") {
      event.preventDefault();
      setMoving(null);
      announce(`${label} déplacé.`);
      void persistPosition(id, element);
      return true;
    }
    if (event.key === "Escape") {
      event.preventDefault();
      setOffset(id, keyboardOrigin.current);
      setMoving(null);
      announce(`Déplacement de ${label} annulé.`);
      return true;
    }
    if (event.key === "Tab") {
      setMoving(null);
      return false;
    }
    event.preventDefault();
    return true;
  };

  const style: CSSProperties = {
    ...baseStyle,
    transform: offset.x || offset.y ? `translate3d(${offset.x}px, ${offset.y}px, 0)` : undefined,
    touchAction: "none",
    zIndex: moving || dragging ? 30 : undefined,
  };

  return {
    moving,
    dragging,
    handleKey,
    itemProps: {
      "data-desktop-item": id,
      "data-testid": `desktop-item-${id}`,
      "data-placed": baseStyle ? "true" : undefined,
      "data-moving": moving ? "true" : undefined,
      "data-moved": offset.x || offset.y ? "true" : undefined,
      style,
      onPointerDown,
      onPointerMove,
      onPointerUp: endDrag,
      onPointerCancel: endDrag,
      onClickCapture,
    },
  };
}

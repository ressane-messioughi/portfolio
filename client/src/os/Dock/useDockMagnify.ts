import { createContext, useCallback, useContext, useEffect, useMemo, useRef, type PointerEvent } from "react";
import { useMotionValue, useSpring, useTransform, type MotionValue } from "framer-motion";
import { useMotionPreset } from "@/animations";
import type { DockPosition } from "@/api/types";

/**
 * Grossissement du Dock façon macOS, sans aucun rendu React pendant le survol :
 * - deux MotionValues lissées par ressort (abscisse du curseur, présence 0 → 1) ;
 * - les centres des éléments sont mesurés une fois (à l'entrée du pointeur), jamais à chaque image ;
 * - chaque élément lit son échelle et son décalage horizontal (transform) dans un calcul partagé par image ;
 * - le fond s'élargit par `scaleX` de la largeur totale gagnée.
 */
type Slot = { element: HTMLElement; magnify: boolean };
type Layout = { scale: number; offset: number };
type Frame = { x: number; presence: number; layouts: Map<string, Layout>; extra: number };

export type DockMagnifier = {
  /** Handlers à poser sur la rangée d'icônes. */
  bind: {
    onPointerEnter: (event: PointerEvent<HTMLElement>) => void;
    onPointerMove: (event: PointerEvent<HTMLElement>) => void;
    onPointerLeave: () => void;
  };
  rowRef: (node: HTMLElement | null) => void;
  /** Échelle horizontale du fond (1 = repos). */
  backgroundScale: MotionValue<number>;
  register: (key: string, element: HTMLElement | null, magnify: boolean) => void;
  /** Lecture interne pour `useDockSlot`. */
  read: (key: string) => Layout;
  /** Taille d'icône rendue (px) et position du Dock (thème v1.11). */
  iconSize: number;
  position: DockPosition;
};

const DockMagnifyContext = createContext<DockMagnifier | null>(null);
export const DockMagnifyProvider = DockMagnifyContext.Provider;

function useDockMagnifier(): DockMagnifier {
  const value = useContext(DockMagnifyContext);
  if (!value) throw new Error("Les éléments du Dock doivent être rendus dans le Dock.");
  return value;
}

/**
 * Élément du Dock : s'enregistre (mesure au repos) et renvoie ses MotionValues — échelle de l'icône,
 * décalage horizontal, élévation de l'info-bulle. `magnify: false` pour les séparateurs.
 */
export function useDockSlot(key: string, magnify = true) {
  const { register, read, iconSize, position } = useDockMagnifier();
  const attach = useCallback((node: HTMLElement | null) => register(key, node, magnify), [register, key, magnify]);
  const scale = useTransform(() => read(key).scale);
  /** Décalage le long du Dock (x en bas, y à gauche / à droite). */
  const x = useTransform(() => read(key).offset);
  const lift = useTransform(scale, (s) => -iconSize * (s - 1));
  return { attach, scale, x, lift, iconSize, position };
}

/** Courbe en cloche (cosinus) : 1 au centre, 0 à `range` et au-delà — dérivée continue, pas d'à-coup. */
const bell = (distance: number, range: number) => {
  const t = Math.abs(distance) / range;
  return t >= 1 ? 0 : (Math.cos(Math.PI * t) + 1) / 2;
};

export function useDockMagnify({
  iconSize,
  maxScale,
  position,
}: {
  iconSize: number;
  /** Échelle maximale voulue (taille agrandie / taille) ; 1 = sans agrandissement. */
  maxScale: number;
  position: DockPosition;
}): DockMagnifier {
  const basePreset = useMotionPreset("dockMagnify");
  // Préférence « réduire les animations » : le preset sobre fixe déjà maxScale à 1.
  const preset = useMemo(
    () => ({
      ...basePreset,
      maxScale: basePreset.maxScale === 1 ? 1 : maxScale,
      range: basePreset.range * (iconSize / 54),
    }),
    [basePreset, maxScale, iconSize],
  );
  const vertical = position !== "bottom";
  const geometry = useRef({ iconSize, vertical });
  const pointer = useMotionValue(0);
  const presence = useMotionValue(0);
  const x = useSpring(pointer, preset.pointerSpring);
  const p = useSpring(presence, preset.presenceSpring);

  const slots = useRef(new Map<string, Slot>());
  const centers = useRef<{ key: string; center: number; magnify: boolean }[]>([]);
  const rowWidth = useRef(1);
  const rowLeft = useRef(0);
  const row = useRef<HTMLElement | null>(null);
  const frame = useRef<Frame>({ x: Number.NaN, presence: Number.NaN, layouts: new Map(), extra: 0 });
  useEffect(() => {
    geometry.current = { iconSize, vertical };
    frame.current.x = Number.NaN;
  }, [iconSize, vertical]);
  const presetRef = useRef(preset);
  useEffect(() => {
    presetRef.current = preset;
  }, [preset]);

  /** Positions au repos (offsetLeft ignore les transforms) : lu à l'entrée du pointeur seulement. */
  const measure = useCallback(() => {
    const node = row.current;
    if (!node) return;
    const { vertical: v } = geometry.current;
    rowWidth.current = Math.max(1, v ? node.offsetHeight : node.offsetWidth);
    const rect = node.getBoundingClientRect();
    rowLeft.current = v ? rect.top : rect.left;
    centers.current = [...slots.current.entries()]
      .filter(([, slot]) => slot.element.isConnected)
      .map(([key, slot]) => ({
        key,
        magnify: slot.magnify,
        center: v
          ? slot.element.offsetTop + slot.element.offsetHeight / 2
          : slot.element.offsetLeft + slot.element.offsetWidth / 2,
      }))
      .sort((a, b) => a.center - b.center);
    frame.current.x = Number.NaN; // invalide le calcul en cache
  }, []);

  /** Calcul partagé par image : tous les éléments lisent le même résultat pour (x, présence). */
  const compute = useCallback((xv: number, pv: number): Frame => {
    const cached = frame.current;
    if (cached.x === xv && cached.presence === pv) return cached;
    const { maxScale, range } = presetRef.current;
    const scales = centers.current.map((c) =>
      c.magnify && pv > 0.001 ? 1 + (maxScale - 1) * pv * bell(xv - c.center, range) : 1,
    );
    const extras = scales.map((s) => geometry.current.iconSize * (s - 1));
    const total = extras.reduce((sum, e) => sum + e, 0);
    const layouts = new Map<string, Layout>();
    let before = 0;
    centers.current.forEach((c, i) => {
      layouts.set(c.key, { scale: scales[i], offset: before + extras[i] / 2 - total / 2 });
      before += extras[i];
    });
    frame.current = { x: xv, presence: pv, layouts, extra: total };
    return frame.current;
  }, []);

  const backgroundScale = useTransform(() => 1 + compute(x.get(), p.get()).extra / rowWidth.current);

  const register = useCallback((key: string, element: HTMLElement | null, magnify: boolean) => {
    if (element) slots.current.set(key, { element, magnify });
    else slots.current.delete(key);
  }, []);

  const read = useCallback(
    (key: string): Layout => compute(x.get(), p.get()).layouts.get(key) ?? { scale: 1, offset: 0 },
    [compute, x, p],
  );

  const bind = useMemo(
    () => ({
      onPointerEnter: (event: PointerEvent<HTMLElement>) => {
        if (event.pointerType !== "mouse") return;
        measure();
        const local = (geometry.current.vertical ? event.clientY : event.clientX) - rowLeft.current;
        // Entrée : le curseur est placé sans glissade ; seule la présence monte en douceur.
        if (p.get() < 0.05) x.jump(local);
        pointer.set(local);
        presence.set(1);
      },
      onPointerMove: (event: PointerEvent<HTMLElement>) => {
        if (event.pointerType !== "mouse") return;
        if (presence.get() === 0) {
          measure();
          presence.set(1);
        }
        pointer.set((geometry.current.vertical ? event.clientY : event.clientX) - rowLeft.current);
      },
      onPointerLeave: () => presence.set(0),
    }),
    [measure, p, pointer, presence, x],
  );

  const rowRef = useCallback((node: HTMLElement | null) => {
    row.current = node;
  }, []);

  return { bind, rowRef, backgroundScale, register, read, iconSize, position };
}

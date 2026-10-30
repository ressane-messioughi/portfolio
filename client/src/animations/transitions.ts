// Courbes et durées partagées. Modifier ici change toutes les animations qui les utilisent.
import type { Transition } from "framer-motion";

export const easings = {
  /** Courbe « standard » macOS. */
  standard: [0.2, 0.8, 0.2, 1] as const,
  emphasized: [0.32, 0.72, 0, 1] as const,
  exit: [0.4, 0, 1, 1] as const,
};

export const durations = {
  instant: 0,
  fast: 0.14,
  base: 0.22,
  slow: 0.34,
};

export const transitions = {
  instant: { duration: durations.instant } satisfies Transition,
  fade: { duration: durations.base, ease: easings.standard } satisfies Transition,
  fadeFast: { duration: durations.fast, ease: easings.standard } satisfies Transition,
  springSoft: { type: "spring", stiffness: 420, damping: 34, mass: 0.9 } satisfies Transition,
  springSnappy: { type: "spring", stiffness: 560, damping: 38 } satisfies Transition,
  emphasized: { duration: durations.slow, ease: easings.emphasized } satisfies Transition,
};

/** Convertit une courbe de Bézier en valeur CSS (pour les transitions CSS de react-rnd). */
export function cssEase(curve: readonly [number, number, number, number]): string {
  return `cubic-bezier(${curve.join(", ")})`;
}

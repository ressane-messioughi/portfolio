import { useEffect, useRef } from "react";
import { animate, useMotionValue, useSpring, useTransform, type MotionValue } from "framer-motion";

/**
 * Démarrage (F37) : paramètres d'animation centralisés.
 * - `boot` : rythme de l'écran de lignes et de l'écran de session ;
 * - `split` : ouverture scindée au défilement (moitié haute qui monte, moitié basse qui descend).
 */
export const bootMotion = {
  /** Pause après la dernière ligne avant l'écran de session. */
  afterLinesMs: 650,
  /** Délai avant l'indication « Faites défiler pour ouvrir ». */
  hintDelayMs: 900,
  /** Reduced-motion : écran de session affiché brièvement, total ≤ 1 s. */
  reducedWelcomeMs: 550,
  fade: { duration: 0.35, ease: [0.4, 0, 0.2, 1] as const },
  /** Apparition de l'indication « Faites défiler pour ouvrir ». */
  hint: {
    initial: { opacity: 0 },
    animate: { opacity: 1 },
    transition: { duration: 0.35, ease: [0.4, 0, 0.2, 1] as const },
  },
  cursor: {
    animate: { opacity: [1, 1, 0, 0] },
    transition: { duration: 1.05, repeat: Infinity, times: [0, 0.5, 0.5, 1], ease: "linear" as const },
  },
};

export const splitMotion = {
  /** Au-delà, l'ouverture s'achève seule ; en dessous, elle se referme. */
  threshold: 0.35,
  /** Distance de défilement (fraction de la hauteur d'écran) pour une ouverture complète. */
  travel: 0.9,
  /** Fin du geste détectée après ce silence (molette / trackpad). */
  idleMs: 140,
  follow: { stiffness: 260, damping: 32, mass: 0.6 },
  settle: { type: "spring" as const, stiffness: 160, damping: 24, mass: 0.9 },
};

type SplitOptions = { enabled: boolean; onOpened: () => void };

export type SplitReveal = {
  progress: MotionValue<number>;
  topY: MotionValue<string>;
  bottomY: MotionValue<string>;
  /** Écran tactile (iPhone, iPad) : l'écran entier monte, comme le déverrouillage iOS. */
  fullY: MotionValue<string>;
  seamOpacity: MotionValue<number>;
  hintOpacity: MotionValue<number>;
  /** Ouverture complète (Entrée, Espace, flèche bas, bouton). */
  open: () => void;
};

/**
 * Ouverture pilotée par le défilement (molette, trackpad, swipe vers le haut) : MotionValue + ressort,
 * aucun re-render React pendant le geste. Le défilement de la page est bloqué tant que `enabled`.
 */
export function useSplitReveal({ enabled, onOpened }: SplitOptions): SplitReveal {
  const progress = useMotionValue(0);
  const smooth = useSpring(progress, splitMotion.follow);
  const topY = useTransform(smooth, (v) => `${-v * 50}%`);
  const bottomY = useTransform(smooth, (v) => `${v * 50}%`);
  const fullY = useTransform(smooth, (v) => `${-v * 100}%`);
  // Le trait lumineux n'apparaît que pendant l'ouverture : au repos, l'écran n'est pas visiblement coupé en deux.
  const seamOpacity = useTransform(smooth, [0, 0.04, 0.6], [0, 1, 0]);
  const hintOpacity = useTransform(smooth, [0, 0.2], [1, 0]);
  const onOpenedRef = useRef(onOpened);
  useEffect(() => {
    onOpenedRef.current = onOpened;
  }, [onOpened]);
  const done = useRef(false);

  const settle = (target: 0 | 1) => {
    if (done.current) return;
    if (target === 1) done.current = true;
    void animate(progress, target, {
      ...splitMotion.settle,
      onComplete: () => {
        if (target === 1) onOpenedRef.current();
      },
    });
  };
  const settleRef = useRef(settle);
  useEffect(() => {
    settleRef.current = settle;
  });

  useEffect(() => {
    if (!enabled) return;
    const root = document.documentElement;
    const previousOverflow = root.style.overflow;
    root.style.overflow = "hidden";
    let idle = 0;
    let touchY: number | null = null;
    const advance = (deltaPx: number) => {
      if (done.current) return;
      progress.stop(); // un geste reprend la main sur un retour en place encore en cours
      const next = Math.min(1, Math.max(0, progress.get() + deltaPx / (window.innerHeight * splitMotion.travel)));
      progress.set(next);
      window.clearTimeout(idle);
      idle = window.setTimeout(
        () => settleRef.current(progress.get() >= splitMotion.threshold ? 1 : 0),
        splitMotion.idleMs,
      );
    };
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      advance(event.deltaMode === 1 ? event.deltaY * 32 : event.deltaY);
    };
    const onTouchStart = (event: TouchEvent) => {
      touchY = event.touches[0]?.clientY ?? null;
    };
    const onTouchMove = (event: TouchEvent) => {
      event.preventDefault();
      const y = event.touches[0]?.clientY;
      if (touchY === null || y === undefined) return;
      advance(touchY - y);
      touchY = y;
    };
    window.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("touchstart", onTouchStart, { passive: true });
    window.addEventListener("touchmove", onTouchMove, { passive: false });
    return () => {
      window.clearTimeout(idle);
      root.style.overflow = previousOverflow;
      window.removeEventListener("wheel", onWheel);
      window.removeEventListener("touchstart", onTouchStart);
      window.removeEventListener("touchmove", onTouchMove);
    };
  }, [enabled, progress]);

  return { progress, topY, bottomY, fullY, seamOpacity, hintOpacity, open: () => settle(1) };
}

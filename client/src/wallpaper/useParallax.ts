import { useEffect } from "react";
import { animate, useMotionValue, useSpring, type MotionValue } from "framer-motion";

const SPRING = { stiffness: 40, damping: 18, mass: 0.6 };

/**
 * Position normalisée (-1..1) qui pilote la parallaxe du fond d'écran.
 * Souris : suit le pointeur. Écran tactile : lente dérive automatique. Désactivée → reste à 0.
 */
export function useParallax(enabled: boolean): { x: MotionValue<number>; y: MotionValue<number> } {
  const rawX = useMotionValue(0);
  const rawY = useMotionValue(0);
  const x = useSpring(rawX, SPRING);
  const y = useSpring(rawY, SPRING);

  useEffect(() => {
    if (!enabled) {
      rawX.set(0);
      rawY.set(0);
      return;
    }
    const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
    if (!finePointer) {
      const ax = animate(rawX, [-0.6, 0.6], {
        duration: 22,
        repeat: Infinity,
        repeatType: "mirror",
        ease: "easeInOut",
      });
      const ay = animate(rawY, [-0.3, 0.3], {
        duration: 15,
        repeat: Infinity,
        repeatType: "mirror",
        ease: "easeInOut",
      });
      return () => {
        ax.stop();
        ay.stop();
      };
    }
    const onMove = (event: PointerEvent) => {
      rawX.set((event.clientX / window.innerWidth) * 2 - 1);
      rawY.set((event.clientY / window.innerHeight) * 2 - 1);
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => window.removeEventListener("pointermove", onMove);
  }, [enabled, rawX, rawY]);

  return { x, y };
}

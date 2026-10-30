import { usePrefersReducedMotion } from "@/hooks/usePrefersReducedMotion";
import { presets, reducedPresets, type PresetName, type Presets } from "./presets";

/** Renvoie le preset demandé, ou sa variante sobre si l'utilisateur préfère moins d'animations. */
export function getMotionPreset<K extends PresetName>(name: K, reduced: boolean): Presets[K] {
  if (reduced) {
    const alternative = reducedPresets[name];
    if (alternative) return alternative as Presets[K];
  }
  return presets[name];
}

export function useMotionPreset<K extends PresetName>(name: K): Presets[K] {
  const reduced = usePrefersReducedMotion();
  return getMotionPreset(name, reduced);
}

/** Props d'apparition d'un élément de liste, avec délai progressif selon son index. */
export function useListItemMotion(index: number) {
  const { stagger, maxDelay, initial, animate, exit, transition } = useMotionPreset("listItem");
  return {
    initial,
    animate,
    exit,
    transition: { ...transition, delay: Math.min(index * stagger, maxDelay) },
  };
}

/** Props d'apparition au défilement (whileInView), avec délai progressif optionnel selon l'index. */
export function useScrollReveal(index = 0) {
  const { initial, whileInView, viewport, transition, stagger, maxDelay } = useMotionPreset("scrollReveal");
  return { initial, whileInView, viewport, transition: { ...transition, delay: Math.min(index * stagger, maxDelay) } };
}

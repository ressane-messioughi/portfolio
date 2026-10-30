export { presets, reducedPresets, type PresetName, type Presets, type MinimizeTarget } from "./presets";
export { transitions, durations, easings, cssEase } from "./transitions";
export { useMotionPreset, getMotionPreset, useListItemMotion, useScrollReveal } from "./useMotionPreset";
export { EffectOverlay } from "./effects/EffectOverlay";
export { playEffect, useEffectStore } from "./effects/store";
export { bootMotion, splitMotion, useSplitReveal, type SplitReveal } from "./sessionSplit";

/** Chargement différé des fonctionnalités d'animation (`<LazyMotion features={loadMotionFeatures}>`). */
export async function loadMotionFeatures() {
  return (await import("./features")).default;
}

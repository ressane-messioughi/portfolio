import { useSettingsStore } from "@/store/settings";
import { useMediaQuery } from "./useMediaQuery";

/** Préférence système, ou réglage « Réduire les animations » du thème (v1.11), qui s'y ajoute. */
export function usePrefersReducedMotion(): boolean {
  const system = useMediaQuery("(prefers-reduced-motion: reduce)");
  const forced = useSettingsStore((s) => s.settings.theme.reduceMotion);
  return system || forced;
}

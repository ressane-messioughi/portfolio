import { useSyncExternalStore } from "react";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

export type ThemePreference = "auto" | "light" | "dark";
export type ColorScheme = "light" | "dark";

type ThemeState = { preference: ThemePreference; setPreference: (preference: ThemePreference) => void };

/** Apparence des fenêtres (mode clair / sombre), « auto » = réglage du système. Préférence propre au visiteur. */
export const useThemeStore = create<ThemeState>()(
  persist((set) => ({ preference: "auto", setPreference: (preference) => set({ preference }) }), {
    name: "ressane-appearance",
    storage: createJSONStorage(() => localStorage),
  }),
);

const QUERY = "(prefers-color-scheme: light)";

function subscribe(callback: () => void) {
  const media = window.matchMedia(QUERY);
  media.addEventListener("change", callback);
  return () => media.removeEventListener("change", callback);
}

/** Schéma effectif : préférence explicite, sinon celui du système. */
export function useColorScheme(): ColorScheme {
  const preference = useThemeStore((s) => s.preference);
  const systemLight = useSyncExternalStore(
    subscribe,
    () => window.matchMedia(QUERY).matches,
    () => false,
  );
  if (preference !== "auto") return preference;
  return systemLight ? "light" : "dark";
}

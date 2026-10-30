import { create } from "zustand";
import type { AppId } from "@/apps/registry";

type LaunchState = {
  /** Centre (px) de l'icône touchée : point d'origine de l'animation d'ouverture. */
  origin: { x: number; y: number } | null;
  /** Élément qui reprend le focus à la fermeture de l'app (l'icône qui l'a ouverte). */
  trigger: HTMLElement | null;
  /** Apps récentes (Dock de l'iPad), la plus récente en premier. */
  recents: AppId[];
  setLaunch: (origin: { x: number; y: number }, trigger: HTMLElement) => void;
  pushRecent: (appId: AppId) => void;
  clearOrigin: () => void;
};

export const RECENTS_MAX = 3;

export const useLaunchStore = create<LaunchState>()((set, get) => ({
  origin: null,
  trigger: null,
  recents: [],
  setLaunch: (origin, trigger) => set({ origin, trigger }),
  clearOrigin: () => set({ origin: null }),
  pushRecent: (appId) =>
    set({ recents: [appId, ...get().recents.filter((id) => id !== appId)].slice(0, RECENTS_MAX + 4) }),
}));

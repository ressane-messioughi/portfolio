import { create } from "zustand";
import type { BootLine, BootSettings } from "@/api/types";

const SEEN_KEY = "boot_seen";

export function bootSeen(): boolean {
  try {
    return window.localStorage.getItem(SEEN_KEY) === "1";
  } catch {
    return false;
  }
}

function setSeen(seen: boolean): void {
  try {
    if (seen) window.localStorage.setItem(SEEN_KEY, "1");
    else window.localStorage.removeItem(SEEN_KEY);
  } catch {
    // Stockage indisponible : le démarrage pourra se rejouer, sans gravité.
  }
}

export type BootRun = {
  id: number;
  boot: BootSettings;
  /** Lignes retenues pour ce démarrage (lignes cachées tirées à 1/hiddenChance). */
  lines: BootLine[];
  /** Aperçu depuis l'admin : ne marque pas le démarrage comme vu. */
  preview: boolean;
};

type BootState = {
  run: BootRun | null;
  start: (boot: BootSettings, options?: { preview?: boolean }) => void;
  finish: () => void;
  /** « Rejouer » de l'admin : efface boot_seen puis relance. */
  replay: (boot: BootSettings) => void;
};

let counter = 0;

export const useBootStore = create<BootState>()((set, get) => ({
  run: null,
  start: (boot, options) => {
    const chance = Math.max(2, boot.hiddenChance);
    const lines = boot.lines.filter((line) => !line.hidden || Math.random() < 1 / chance);
    counter += 1;
    set({ run: { id: counter, boot, lines, preview: options?.preview ?? false } });
  },
  finish: () => {
    const run = get().run;
    if (run && !run.preview) setSeen(true);
    set({ run: null });
  },
  replay: (boot) => {
    setSeen(false);
    get().start(boot);
  },
}));

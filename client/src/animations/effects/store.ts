import { create } from "zustand";
import type { TerminalEffect } from "@/api/types";

export const DEFAULT_EFFECT_MS = 3000;

type EffectState = {
  current: { effect: TerminalEffect; durationMs: number; key: number } | null;
  play: (effect: TerminalEffect, durationMs?: number) => void;
  stop: () => void;
};

export const useEffectStore = create<EffectState>()((set) => ({
  current: null,
  play: (effect, durationMs) =>
    set({
      current: {
        effect,
        durationMs: Math.min(15000, Math.max(500, durationMs ?? DEFAULT_EFFECT_MS)),
        key: Date.now(),
      },
    }),
  stop: () => set({ current: null }),
}));

/** Lance un effet plein écran (commande Terminal `effect`, API v1.7.2). */
export function playEffect(effect: TerminalEffect, durationMs?: number): void {
  useEffectStore.getState().play(effect, durationMs);
}

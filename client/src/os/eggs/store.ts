import { create } from "zustand";
import { listPublicEggs } from "@/api/eggs";
import type { PublicEasterEgg } from "@/api/types";
import { useAuthStore } from "@/store/auth";

/** Easter eggs publics, chargés en différé (après l'affichage du bureau) et partagés avec le Terminal. */
type EggsState = {
  items: PublicEasterEgg[];
  status: "idle" | "loading" | "ready";
  load: () => Promise<void>;
};

export const useEggsStore = create<EggsState>()((set, get) => ({
  items: [],
  status: "idle",
  load: async () => {
    if (get().status !== "idle") return;
    set({ status: "loading" });
    try {
      const { items } = await listPublicEggs(undefined, useAuthStore.getState().token !== null);
      set({ items, status: "ready" });
    } catch {
      set({ status: "ready" });
    }
  },
}));

/** Résolution d'un egg `terminal` : deux premiers mots, puis le premier (comme les commandes, API §6 quater). */
export function resolveEggCommand(
  eggs: PublicEasterEgg[],
  input: string,
): { egg: PublicEasterEgg; args: string[] } | null {
  const raw = input.trim().split(/\s+/).filter(Boolean);
  const words = raw.map((w) => w.toLowerCase());
  const find = (name: string) => eggs.find((e) => e.trigger.type === "terminal" && e.trigger.command === name);
  if (words.length > 1) {
    const two = find(`${words[0]} ${words[1]}`);
    if (two) return { egg: two, args: raw.slice(2) };
  }
  const one = words[0] ? find(words[0]) : undefined;
  return one ? { egg: one, args: raw.slice(1) } : null;
}

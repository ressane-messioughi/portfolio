import { create } from "zustand";
import { HINTS_PATH, type Hint, type HintLocation } from "@/api/v111";
import type { ItemsResponse } from "@/api/types";
import { apiFetch } from "@/lib/api";

/** Indices trouvés (ids), mémoire locale du visiteur (API v1.11 : `fib_found`). */
const FOUND_KEY = "fib_found";
import { HINTS_COMPLETE_EVENT } from "./events";

export { HINTS_COMPLETE_EVENT };

function readFound(): number[] {
  try {
    const raw: unknown = JSON.parse(window.localStorage.getItem(FOUND_KEY) ?? "[]");
    return Array.isArray(raw) ? raw.filter((v): v is number => Number.isInteger(v)) : [];
  } catch {
    return [];
  }
}

function writeFound(ids: number[]): void {
  try {
    window.localStorage.setItem(FOUND_KEY, JSON.stringify(ids.slice(-100)));
  } catch {
    // Stockage indisponible : mémoire de la page seulement.
  }
}

let loading: Promise<void> | null = null;

type HintsState = {
  items: Hint[];
  status: "idle" | "loading" | "ready";
  found: number[];
  load: () => Promise<void>;
  /** Marque un indice trouvé ; suite complète (tous les publiés) → événement `hints:complete` (egg `fibonacci`). */
  markFound: (id: number) => void;
};

export const useHintsStore = create<HintsState>()((set, get) => ({
  items: [],
  status: "idle",
  found: typeof window === "undefined" ? [] : readFound(),
  load: async () => {
    if (get().status === "ready") return;
    // Un seul chargement partagé : l'action `hint` peut attendre celui déjà lancé par le bureau.
    loading ??= (async () => {
      set({ status: "loading" });
      try {
        const { items } = await apiFetch<ItemsResponse<Hint>>(HINTS_PATH, { auth: false });
        set({ items: items.filter((h) => h.published).sort((a, b) => a.index - b.index), status: "ready" });
      } catch {
        set({ status: "ready" });
      }
    })();
    await loading;
  },
  markFound: (id) => {
    const { found, items } = get();
    if (found.includes(id) || !items.some((h) => h.id === id)) return;
    const next = [...found, id];
    writeFound(next);
    set({ found: next });
    if (items.length > 0 && items.every((h) => next.includes(h.id))) {
      window.dispatchEvent(new Event(HINTS_COMPLETE_EVENT));
    }
  },
}));

/** Indices publiés d'un emplacement (jamais `terminal` : révélé seulement par l'action `hint`). */
export function useHintsAt(location: Exclude<HintLocation, "terminal">): Hint[] {
  const items = useHintsStore((s) => s.items);
  return items.filter((h) => h.location === location);
}

/** Texte affiché d'un indice révélé. */
export const hintLine = (hint: Hint) => `Indice ${hint.index} · ${hint.value} — ${hint.text}`;

/** Résout un indice pour l'action `hint` (chargement à la demande) ; inconnu ou non publié → null. */
export async function findHint(hintId: number): Promise<Hint | null> {
  await useHintsStore.getState().load();
  return useHintsStore.getState().items.find((h) => h.id === hintId) ?? null;
}

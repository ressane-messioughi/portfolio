import { postEggHit } from "@/api/eggs";
import type { EggStep } from "@/api/types";
import { useAuthStore } from "@/store/auth";
import { useFxStore } from "../actions/fxStore";
import { runSteps } from "../actions/runAction";

const SEEN_KEY = "egg_seen";
/** Mémoire de la page (si le stockage local est indisponible). */
const seenInPage = new Set<number>();
const running = new Set<number>();

function readSeen(): number[] {
  try {
    const raw: unknown = JSON.parse(window.localStorage.getItem(SEEN_KEY) ?? "[]");
    return Array.isArray(raw) ? raw.filter((v): v is number => Number.isInteger(v)) : [];
  } catch {
    return [];
  }
}

function alreadySeen(id: number): boolean {
  return seenInPage.has(id) || readSeen().includes(id);
}

function markSeen(id: number): void {
  seenInPage.add(id);
  try {
    window.localStorage.setItem(SEEN_KEY, JSON.stringify([...new Set([...readSeen(), id])].slice(-200)));
  } catch {
    // Stockage indisponible : la mémoire de la page suffit.
  }
}

type EggLike = { id: number; frequency: "once" | "always"; steps: EggStep[] };

/**
 * Lance un easter egg : un egg en cours n'est pas relancé, Échap interrompt les étapes restantes (et ferme le
 * message plein écran). `test` (bouton « Tester » de l'admin) : ni mémoire `once`, ni compteur.
 */
export async function triggerEgg(
  egg: EggLike,
  options: { test?: boolean; args?: string[]; onPrint?: (lines: string[]) => void } = {},
): Promise<boolean> {
  if (running.has(egg.id)) return false;
  if (!options.test && egg.frequency === "once") {
    if (alreadySeen(egg.id)) return false;
    markSeen(egg.id);
  }
  running.add(egg.id);
  const controller = new AbortController();
  const onKey = (event: KeyboardEvent) => {
    if (event.key !== "Escape") return;
    controller.abort();
    useFxStore.getState().setSplash(null);
  };
  window.addEventListener("keydown", onKey);
  if (!options.test && useAuthStore.getState().token === null) void postEggHit(egg.id);
  try {
    await runSteps(egg.steps, { signal: controller.signal, args: options.args, onPrint: options.onPrint });
  } finally {
    window.removeEventListener("keydown", onKey);
    running.delete(egg.id);
  }
  return true;
}

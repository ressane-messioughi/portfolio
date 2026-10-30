import { apiFetch } from "@/lib/api";
import type { EasterEgg, EasterEggInput, ItemsResponse, PublicEasterEgg } from "./types";

/** Easter eggs (API v1.10 §6 decies). */
export const EGGS_PATH = "/api/easter-eggs";

export function listPublicEggs(signal?: AbortSignal, admin = false): Promise<ItemsResponse<PublicEasterEgg>> {
  // Avec un jeton admin la route renvoie aussi les eggs désactivés : on ne garde que les actifs.
  return apiFetch<ItemsResponse<PublicEasterEgg>>(EGGS_PATH, {
    signal,
    query: admin ? { status: "enabled" } : undefined,
  });
}

export function createEgg(input: EasterEggInput): Promise<EasterEgg> {
  return apiFetch<EasterEgg>(EGGS_PATH, { method: "POST", body: input });
}

/** PATCH partiel ; `trigger` et `steps` sont remplacés entièrement. */
export function updateEgg(id: number, patch: Partial<EasterEggInput>): Promise<EasterEgg> {
  return apiFetch<EasterEgg>(`${EGGS_PATH}/${id}`, { method: "PATCH", body: patch });
}

export function deleteEgg(id: number): Promise<void> {
  return apiFetch<void>(`${EGGS_PATH}/${id}`, { method: "DELETE" });
}

export function resetEggHits(id: number): Promise<EasterEgg> {
  return apiFetch<EasterEgg>(`${EGGS_PATH}/${id}/hits`, { method: "DELETE" });
}

/** Déclenchement public : sans attendre, erreurs ignorées ; jamais de jeton envoyé. */
export async function postEggHit(id: number): Promise<void> {
  try {
    await apiFetch<void>(`${EGGS_PATH}/${id}/hits`, { method: "POST", auth: false, keepalive: true });
  } catch {
    // Compteur indicatif : un échec n'a aucune conséquence.
  }
}

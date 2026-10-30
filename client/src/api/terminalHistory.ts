import { apiDownload, apiFetch, type QueryParams } from "@/lib/api";
import type { Paginated, TerminalHistoryEntry } from "./types";

export const TERMINAL_HISTORY_PATH = "/api/terminal/history";

export type HistoryFilters = { q?: string; from?: string; to?: string; unknown?: boolean };

/**
 * Envoi d'une commande saisie (v1.10) : `sessionId` = id de visite en mémoire (§6 duodecies) ; aucun envoi sans visite
 * (robot, admin, mesure désactivée). Ne lève jamais : le Terminal n'attend pas.
 */
export async function postTerminalHistory(input: string, resolved: string | null, sessionId: string): Promise<void> {
  try {
    await apiFetch<void>(TERMINAL_HISTORY_PATH, {
      method: "POST",
      auth: false,
      body: { input: input.slice(0, 2000), resolved: resolved?.slice(0, 64) ?? null, sessionId },
    });
  } catch {
    // Historique facultatif : erreurs (429, réseau…) ignorées.
  }
}

export function historyQuery(filters: HistoryFilters): QueryParams {
  return {
    q: filters.q?.trim() || undefined,
    from: filters.from || undefined,
    to: filters.to || undefined,
    unknown: filters.unknown ? "true" : undefined,
  };
}

export function listTerminalHistory(filters: HistoryFilters, page: number, limit = 50) {
  return apiFetch<Paginated<TerminalHistoryEntry>>(TERMINAL_HISTORY_PATH, {
    query: { ...historyQuery(filters), page, limit },
  });
}

export function downloadTerminalHistoryCsv(filters: HistoryFilters): Promise<Blob> {
  return apiDownload(`${TERMINAL_HISTORY_PATH}.csv`, historyQuery(filters));
}

export function deleteTerminalHistory(range: { from?: string; to?: string } | "all") {
  return apiFetch<{ deleted: number }>(TERMINAL_HISTORY_PATH, {
    method: "DELETE",
    query: range === "all" ? { all: "true" } : { from: range.from || undefined, to: range.to || undefined },
  });
}

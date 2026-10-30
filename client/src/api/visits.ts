import { apiDownload, apiFetch, type QueryParams } from "@/lib/api";
import type { Paginated, Visit, VisitStats, VisitSummary } from "./types";

/** Visites (API v1.10 §6 undecies). */
export const VISITS_PATH = "/api/visits";
export const VISITS_SUMMARY_PATH = "/api/visits/summary";
export const VISITS_STATS_PATH = "/api/visits/stats";

export type VisitStart = { path: string; referrer: string | null; layout: Visit["layout"]; lang: string | null };

/** 201 `{ visitId }` ; 204 (visite ignorée : robot, admin, mesure désactivée) → null. */
export async function startVisit(body: VisitStart): Promise<string | null> {
  const result = await apiFetch<{ visitId: string } | undefined>(VISITS_PATH, {
    method: "POST",
    body,
    auth: false,
    keepalive: true,
  });
  return result?.visitId ?? null;
}

export const listVisits = (query: QueryParams) => apiFetch<Paginated<Visit>>(VISITS_PATH, { query });
export const visitStats = (query: QueryParams) => apiFetch<VisitStats>(VISITS_STATS_PATH, { query });
export const downloadVisitsCsv = (query: QueryParams) => apiDownload("/api/visits.csv", query);
export const deleteVisits = (query: QueryParams) =>
  apiFetch<{ deleted: number }>(VISITS_PATH, { method: "DELETE", query });
export const renameVisit = (id: string, label: string | null) =>
  apiFetch<Visit>(`${VISITS_PATH}/${id}`, { method: "PATCH", body: { label } });
export type { VisitSummary };

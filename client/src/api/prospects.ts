import { apiFetch } from "@/lib/api";
import type { Prospect, ProspectInput } from "./types";

export const PROSPECTS_PATH = "/api/prospects";
export const PROSPECT_STATS_PATH = "/api/prospects/stats";

export function createProspect(input: ProspectInput): Promise<Prospect> {
  return apiFetch<Prospect>(PROSPECTS_PATH, { method: "POST", body: input });
}

export function updateProspect(id: number, input: Partial<ProspectInput>): Promise<Prospect> {
  return apiFetch<Prospect>(`${PROSPECTS_PATH}/${id}`, { method: "PATCH", body: input });
}

export function deleteProspect(id: number): Promise<void> {
  return apiFetch<void>(`${PROSPECTS_PATH}/${id}`, { method: "DELETE" });
}

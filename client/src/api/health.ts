import { apiFetch } from "@/lib/api";
import type { Health } from "./types";

export const HEALTH_PATH = "/api/health";

export function getHealth(signal?: AbortSignal): Promise<Health> {
  return apiFetch<Health>(HEALTH_PATH, { signal, auth: false });
}

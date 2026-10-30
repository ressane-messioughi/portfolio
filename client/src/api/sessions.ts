import { apiDownload, apiFetch, type QueryParams } from "@/lib/api";
import type { Paginated, ReplayPage, SessionDeleted, SessionDetail, SessionSummary } from "./types";

/** Parcours et replay (API v1.10 §6 duodecies), admin. */
export const SESSIONS_PATH = "/api/sessions";

export const listSessions = (query: QueryParams) => apiFetch<Paginated<SessionSummary>>(SESSIONS_PATH, { query });
export const sessionPath = (id: string) => `${SESSIONS_PATH}/${encodeURIComponent(id)}`;
export const getSession = (id: string) => apiFetch<SessionDetail>(sessionPath(id));
export const downloadSessionExport = (id: string) => apiDownload(`${sessionPath(id)}/export`);
export const deleteSession = (id: string) => apiFetch<SessionDeleted>(sessionPath(id), { method: "DELETE" });

const replayPath = (id: string) => `/api/replays/${encodeURIComponent(id)}`;
export const getReplayPage = (id: string, fromSeq: number, signal?: AbortSignal) =>
  apiFetch<ReplayPage>(replayPath(id), { query: { fromSeq }, signal });
export const deleteReplay = (id: string) => apiFetch<void>(replayPath(id), { method: "DELETE" });

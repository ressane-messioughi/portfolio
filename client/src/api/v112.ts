import { apiDownload, apiFetch } from "@/lib/api";
import type { Block } from "./blocks";
import type { ImageVariantsMap, ItemsResponse } from "./types";

// ─── Pages libres (API v1.12 §6 quindecies) ──────────────────────────
export type PageStatus = "draft" | "published";
export type Page = {
  id: number;
  slug: string;
  title: string;
  description: string | null;
  coverImage: string | null;
  /** Absent de la liste publique anonyme. */
  blocks?: Block[];
  status: PageStatus;
  showInDock: boolean;
  icon: string | null;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
  imageVariants?: ImageVariantsMap;
};
export type PageInput = {
  title: string;
  slug?: string;
  description?: string | null;
  coverImage?: string | null;
  blocks: Block[];
  status?: PageStatus;
  showInDock?: boolean;
  icon?: string | null;
  publishedAt?: string | null;
};
export const PAGES_PATH = "/api/pages";
export const createPage = (input: PageInput) => apiFetch<Page>(PAGES_PATH, { method: "POST", body: input });
export const updatePage = (id: number, patch: Partial<PageInput>) =>
  apiFetch<Page>(`${PAGES_PATH}/${id}`, { method: "PATCH", body: patch });
export const deletePage = (id: number) => apiFetch<void>(`${PAGES_PATH}/${id}`, { method: "DELETE" });

// ─── Connexions (menu Wi-Fi) ─────────────────────────────────────────
export type Connection = {
  id: number;
  firstName: string;
  lastName: string;
  role: string | null;
  photoUrl: string | null;
  linkedinUrl: string;
  signal: 1 | 2 | 3;
  order: number;
  createdAt: string;
  updatedAt: string;
};
export type ConnectionInput = Pick<
  Connection,
  "firstName" | "lastName" | "role" | "photoUrl" | "linkedinUrl" | "signal"
>;
export const CONNECTIONS_PATH = "/api/connections";
export const createConnection = (input: ConnectionInput) =>
  apiFetch<Connection>(CONNECTIONS_PATH, { method: "POST", body: input });
export const updateConnection = (id: number, patch: Partial<ConnectionInput>) =>
  apiFetch<Connection>(`${CONNECTIONS_PATH}/${id}`, { method: "PATCH", body: patch });
export const deleteConnection = (id: number) => apiFetch<void>(`${CONNECTIONS_PATH}/${id}`, { method: "DELETE" });
export const reorderConnections = (ids: number[]) =>
  apiFetch<ItemsResponse<Connection>>(`${CONNECTIONS_PATH}/order`, { method: "PUT", body: { ids } });

// ─── Compteur de visiteurs ───────────────────────────────────────────
export const resetVisitTotal = () =>
  apiFetch<{ total: number; since: string }>("/api/visits/reset-total", { method: "POST", body: { confirm: "RESET" } });

// ─── Corbeille = Finder ──────────────────────────────────────────────
export type TrashKind = "folder" | "text" | "file";
export type TrashNode = {
  id: number;
  parentId: number | null;
  kind: TrashKind;
  name: string;
  content: string | null;
  fileUrl: string | null;
  hidden: boolean;
  order: number;
  createdAt: string;
  updatedAt: string;
};
export type TrashInput = Pick<TrashNode, "parentId" | "kind" | "name" | "content" | "fileUrl" | "hidden">;
export const TRASH_PATH = "/api/trash";
export const createTrashNode = (input: TrashInput) => apiFetch<TrashNode>(TRASH_PATH, { method: "POST", body: input });
export const updateTrashNode = (id: number, patch: Partial<TrashInput>) =>
  apiFetch<TrashNode>(`${TRASH_PATH}/${id}`, { method: "PATCH", body: patch });
export const deleteTrashNode = (id: number) => apiFetch<void>(`${TRASH_PATH}/${id}`, { method: "DELETE" });

// ─── Messages vocaux ─────────────────────────────────────────────────
export type VoiceMessage = {
  id: number;
  name: string | null;
  email: string | null;
  durationSec: number;
  sizeBytes: number;
  mime: string;
  listened: boolean;
  createdAt: string;
};
export const VOICE_PATH = "/api/voice-messages";
export type VoiceSubmit = { audio: Blob; durationSec: number; name: string; email: string; website: string };

export async function sendVoiceMessage(input: VoiceSubmit): Promise<{ message: string }> {
  const form = new FormData();
  const ext = input.audio.type.includes("mp4") ? "m4a" : input.audio.type.includes("ogg") ? "ogg" : "webm";
  form.append("audio", input.audio, `memo.${ext}`);
  form.append("durationSec", String(Math.max(1, Math.round(input.durationSec))));
  form.append("name", input.name);
  form.append("email", input.email);
  form.append("consent", "true");
  form.append("website", input.website);
  return apiFetch<{ message: string }>(VOICE_PATH, { method: "POST", body: form, auth: false });
}
/** Audio privé : lu avec le jeton Bearer puis converti en `objectURL` par l'appelant. */
export const fetchVoiceAudio = (id: number, compat = false) =>
  apiDownload(`${VOICE_PATH}/${id}/audio`, compat ? { format: "m4a" } : undefined);
export const markVoiceListened = (id: number, listened: boolean) =>
  apiFetch<VoiceMessage>(`${VOICE_PATH}/${id}`, { method: "PATCH", body: { listened } });
export const deleteVoiceMessage = (id: number) => apiFetch<void>(`${VOICE_PATH}/${id}`, { method: "DELETE" });

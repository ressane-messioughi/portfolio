import { apiFetch } from "@/lib/api";
import type { Place } from "@/apps/maps/geo";
import type { AssistantQA } from "@/apps/assistant/content";
import type { ItemsResponse } from "./types";

// ─── Plans (API v1.11 §6 quattuordecies) ─────────────────────────────
export const PLACES_ADMIN_PATH = "/api/places";
export type PlaceInput = Omit<Place, "id" | "order" | "createdAt" | "updatedAt">;

export const createPlace = (input: PlaceInput) => apiFetch<Place>(PLACES_ADMIN_PATH, { method: "POST", body: input });
export const updatePlace = (id: number, patch: Partial<PlaceInput>) =>
  apiFetch<Place>(`${PLACES_ADMIN_PATH}/${id}`, { method: "PATCH", body: patch });
export const deletePlace = (id: number) => apiFetch<void>(`${PLACES_ADMIN_PATH}/${id}`, { method: "DELETE" });
export const reorderPlaces = (ids: number[]) =>
  apiFetch<ItemsResponse<Place>>(`${PLACES_ADMIN_PATH}/order`, { method: "PUT", body: { ids } });

// ─── Indices Fibonacci ───────────────────────────────────────────────
export const HINT_LOCATIONS = [
  "boot",
  "desktop",
  "dock",
  "terminal",
  "maps",
  "earth",
  "skull",
  "wallpaper",
  "about",
  "cv",
  "projects",
  "blog",
  "safari",
  "spotlight",
  "assistant",
  "notes",
  "music",
  "quicktime",
  "games",
] as const;
export type HintLocation = (typeof HINT_LOCATIONS)[number];
export type Hint = {
  id: number;
  index: number;
  value: number;
  text: string;
  location: HintLocation;
  published: boolean;
  createdAt: string;
  updatedAt: string;
};
export type HintInput = Pick<Hint, "index" | "value" | "text" | "location" | "published">;
export const HINTS_PATH = "/api/hints";

export const createHint = (input: HintInput) => apiFetch<Hint>(HINTS_PATH, { method: "POST", body: input });
export const updateHint = (id: number, patch: Partial<HintInput>) =>
  apiFetch<Hint>(`${HINTS_PATH}/${id}`, { method: "PATCH", body: patch });
export const deleteHint = (id: number) => apiFetch<void>(`${HINTS_PATH}/${id}`, { method: "DELETE" });

/** F(n) avec F(1) = F(2) = 1 : valeur proposée par l'Admin pour l'indice n. */
export function fibonacci(n: number): number {
  let a = 0;
  let b = 1;
  for (let i = 0; i < n; i++) [a, b] = [b, a + b];
  return a;
}

// ─── Assistant ───────────────────────────────────────────────────────
export const QA_PATH = "/api/assistant/qa";
export type QAInput = Pick<AssistantQA, "question" | "variants" | "answer" | "tags" | "published">;

export const createQA = (input: QAInput) => apiFetch<AssistantQA>(QA_PATH, { method: "POST", body: input });
export const updateQA = (id: number, patch: Partial<QAInput>) =>
  apiFetch<AssistantQA>(`${QA_PATH}/${id}`, { method: "PATCH", body: patch });
export const deleteQA = (id: number) => apiFetch<void>(`${QA_PATH}/${id}`, { method: "DELETE" });
export const reorderQA = (ids: number[]) =>
  apiFetch<ItemsResponse<AssistantQA>>(`${QA_PATH}/order`, { method: "PUT", body: { ids } });

// ─── Recommandations ─────────────────────────────────────────────────
export type RecommendationRelation = "colleague" | "manager" | "client" | "trainer" | "other";
export type RecommendationStatus = "pending" | "approved" | "rejected";
export type Recommendation = {
  id: number;
  name: string;
  role: string;
  relation: RecommendationRelation;
  text: string;
  rating: number | null;
  linkedinUrl: string | null;
  email: string | null;
  status: RecommendationStatus;
  featured: boolean;
  order: number;
  createdAt: string;
  updatedAt: string;
  approvedAt: string | null;
};
export type RecommendationPatch = Partial<
  Pick<Recommendation, "status" | "name" | "role" | "relation" | "text" | "rating" | "linkedinUrl" | "featured">
> & { email?: null };
export const RECOMMENDATIONS_PATH = "/api/recommendations";

export const updateRecommendation = (id: number, patch: RecommendationPatch) =>
  apiFetch<Recommendation>(`${RECOMMENDATIONS_PATH}/${id}`, { method: "PATCH", body: patch });
export const deleteRecommendation = (id: number) =>
  apiFetch<void>(`${RECOMMENDATIONS_PATH}/${id}`, { method: "DELETE" });
export const reorderRecommendations = (ids: number[]) =>
  apiFetch<ItemsResponse<Recommendation>>(`${RECOMMENDATIONS_PATH}/order`, { method: "PUT", body: { ids } });

export const RELATION_LABELS: Record<RecommendationRelation, string> = {
  colleague: "Collègue",
  manager: "Responsable",
  client: "Client",
  trainer: "Formateur",
  other: "Autre",
};

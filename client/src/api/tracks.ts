import { apiFetch } from "@/lib/api";
import type { ItemsResponse, Track, TrackInput } from "./types";

export const TRACKS_PATH = "/api/tracks";

export function createTrack(input: TrackInput): Promise<Track> {
  return apiFetch<Track>(TRACKS_PATH, { method: "POST", body: input });
}

export function updateTrack(id: number, patch: Partial<TrackInput>): Promise<Track> {
  return apiFetch<Track>(`${TRACKS_PATH}/${id}`, { method: "PATCH", body: patch });
}

export function deleteTrack(id: number): Promise<void> {
  return apiFetch<void>(`${TRACKS_PATH}/${id}`, { method: "DELETE" });
}

export function reorderTracks(ids: number[]): Promise<ItemsResponse<Track>> {
  return apiFetch<ItemsResponse<Track>>(`${TRACKS_PATH}/order`, { method: "PUT", body: { ids } });
}

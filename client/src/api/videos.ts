import { apiFetch } from "@/lib/api";
import type { ItemsResponse, Video, VideoInput } from "./types";

export const VIDEOS_PATH = "/api/videos";

export function createVideo(input: VideoInput): Promise<Video> {
  return apiFetch<Video>(VIDEOS_PATH, { method: "POST", body: input });
}

export function updateVideo(id: number, patch: Partial<VideoInput>): Promise<Video> {
  return apiFetch<Video>(`${VIDEOS_PATH}/${id}`, { method: "PATCH", body: patch });
}

export function deleteVideo(id: number): Promise<void> {
  return apiFetch<void>(`${VIDEOS_PATH}/${id}`, { method: "DELETE" });
}

export function reorderVideos(ids: number[]): Promise<ItemsResponse<Video>> {
  return apiFetch<ItemsResponse<Video>>(`${VIDEOS_PATH}/order`, { method: "PUT", body: { ids } });
}

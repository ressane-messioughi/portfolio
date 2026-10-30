import { apiUpload, type UploadOptions } from "@/lib/api";
import type { UploadResult } from "./types";

export const ACCEPTED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif", "image/avif"] as const;

export const ACCEPTED_VIDEO_TYPES = ["video/mp4", "video/webm"] as const;
export const ACCEPTED_PDF_TYPES = ["application/pdf"] as const;
/** v1.7.1 — audio (API §3 bis) : types MIME et extensions acceptés. */
export const ACCEPTED_AUDIO_TYPES = [
  "audio/mpeg",
  "audio/mp4",
  "audio/x-m4a",
  "audio/aac",
  "audio/ogg",
  "audio/wav",
  "audio/x-wav",
  "audio/wave",
  "audio/flac",
  "audio/x-flac",
] as const;
export const ACCEPTED_AUDIO_EXTENSIONS = [".mp3", ".m4a", ".aac", ".ogg", ".oga", ".wav", ".flac"] as const;

/** Téléversement générique (image, vidéo ou PDF : le serveur déduit la famille, API §3 bis). */
export function uploadFile(file: File, options?: UploadOptions): Promise<UploadResult> {
  return apiUpload(file, options);
}

export function uploadImage(file: File, options?: UploadOptions): Promise<UploadResult> {
  return apiUpload(file, options);
}

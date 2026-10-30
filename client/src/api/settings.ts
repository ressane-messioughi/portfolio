import { apiFetch } from "@/lib/api";
import type { SiteSettings, SiteSettingsPatch } from "./types";

export const SETTINGS_PATH = "/api/settings";

/**
 * PATCH /api/settings : n'envoyer que les champs modifiés (un corps vide renvoie 400).
 * La réponse passe par `normalizeSettings` (store) avant usage.
 */
export async function updateSettings(patch: SiteSettingsPatch): Promise<SiteSettings> {
  return apiFetch<SiteSettings>(SETTINGS_PATH, { method: "PATCH", body: patch });
}

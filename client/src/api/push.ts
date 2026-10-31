import { apiFetch } from "@/lib/api";

/** v1.13 — notifications push de l'admin. */
export type PushConfig = { enabled: boolean; publicKey: string | null };
export type PushDevice = { id: number; label: string; endpointHost: string; createdAt: string; lastUsedAt: string | null };

export const PUSH_DEVICES_PATH = "/api/push/subscriptions";
export const getPushConfig = () => apiFetch<PushConfig>("/api/push/config");
export const subscribePush = (body: { endpoint: string; keys: { p256dh: string; auth: string }; label: string }) =>
  apiFetch<PushDevice>(PUSH_DEVICES_PATH, { method: "POST", body });
export const unsubscribePush = (endpoint: string) =>
  apiFetch<void>("/api/push/unsubscribe", { method: "POST", body: { endpoint } });
export const removePushDevice = (id: number) => apiFetch<void>(`${PUSH_DEVICES_PATH}/${id}`, { method: "DELETE" });
export const testPush = () => apiFetch<{ sent: number; failed: number }>("/api/push/test", { method: "POST" });

export const PUSH_EVENTS = ["contact", "chat", "voice", "recommendation", "booking", "visit", "cv", "like"] as const;
export type PushEvent = (typeof PUSH_EVENTS)[number];
export type PushPrefs = Record<PushEvent, boolean>;
export const getPushPrefs = () => apiFetch<PushPrefs>("/api/push/preferences");
export const setPushPrefs = (body: Partial<PushPrefs>) => apiFetch<PushPrefs>("/api/push/preferences", { method: "PUT", body });
/** Public : signale un téléchargement du CV (notification de l'admin ; best-effort, jamais bloquant). */
export const notifyCvDownload = () => {
  void apiFetch<void>("/api/push/events/cv", { method: "POST" }).catch(() => undefined);
};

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

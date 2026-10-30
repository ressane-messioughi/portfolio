import { apiFetch } from "@/lib/api";
import type { ContactInput, ContactMessage, ContactResponse } from "./types";

export const MESSAGES_PATH = "/api/contact/messages";

export function sendContact(input: ContactInput): Promise<ContactResponse> {
  return apiFetch<ContactResponse>("/api/contact", { method: "POST", body: input, auth: false });
}

export function markMessageRead(id: number, read: boolean): Promise<ContactMessage> {
  return apiFetch<ContactMessage>(`${MESSAGES_PATH}/${id}`, { method: "PATCH", body: { read } });
}

export function deleteMessage(id: number): Promise<void> {
  return apiFetch<void>(`${MESSAGES_PATH}/${id}`, { method: "DELETE" });
}

import { apiFetch } from "@/lib/api";
import type {
  ChatInbox,
  ChatMessage,
  ChatMessagesResponse,
  ChatConversationSummary,
  ChatStartInput,
  ChatStartResponse,
  ChatThreadResponse,
} from "./types";

export const CHAT_INBOX_PATH = "/api/chat/inbox";

export type ChatSession = { id: string; token: string };

// ─── Visiteur : jamais d'Authorization admin, jeton de conversation dans X-Chat-Token ───
const visitor = (session: ChatSession) => ({ auth: false, headers: { "X-Chat-Token": session.token } });
const conversationPath = (id: string) => `/api/chat/conversations/${encodeURIComponent(id)}`;

export async function startConversation(input: ChatStartInput): Promise<ChatStartResponse> {
  return apiFetch<ChatStartResponse>("/api/chat/conversations", { method: "POST", body: input, auth: false });
}

export async function fetchVisitorMessages(
  session: ChatSession,
  after: number,
  signal?: AbortSignal,
): Promise<ChatMessagesResponse> {
  return apiFetch<ChatMessagesResponse>(`${conversationPath(session.id)}/messages`, {
    ...visitor(session),
    query: { after },
    signal,
  });
}

export async function sendVisitorMessage(session: ChatSession, text: string): Promise<ChatMessage> {
  return apiFetch<ChatMessage>(`${conversationPath(session.id)}/messages`, {
    ...visitor(session),
    method: "POST",
    body: { text },
  });
}

export async function pingConversation(session: ChatSession): Promise<void> {
  await apiFetch<void>(`${conversationPath(session.id)}/ping`, { ...visitor(session), method: "POST" });
}

// ─── Admin ───
const inboxPath = (id: string) => `${CHAT_INBOX_PATH}/${encodeURIComponent(id)}`;

export async function fetchInbox(signal?: AbortSignal, limit = 50): Promise<ChatInbox> {
  return apiFetch<ChatInbox>(CHAT_INBOX_PATH, { query: { limit }, signal });
}

export async function fetchThread(id: string, after: number, signal?: AbortSignal): Promise<ChatThreadResponse> {
  return apiFetch<ChatThreadResponse>(inboxPath(id), { query: { after }, signal });
}

export async function replyToConversation(id: string, text: string): Promise<ChatMessage> {
  return apiFetch<ChatMessage>(`${inboxPath(id)}/messages`, { method: "POST", body: { text } });
}

export async function updateConversation(
  id: string,
  patch: { status?: "open" | "closed"; read?: true },
): Promise<ChatConversationSummary> {
  return apiFetch<ChatConversationSummary>(inboxPath(id), { method: "PATCH", body: patch });
}

export async function deleteConversation(id: string): Promise<void> {
  await apiFetch<void>(inboxPath(id), { method: "DELETE" });
}

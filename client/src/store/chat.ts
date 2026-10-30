import { useEffect } from "react";
import { create } from "zustand";
import {
  fetchVisitorMessages,
  pingConversation,
  sendVisitorMessage,
  startConversation,
  type ChatSession,
} from "@/api/chat";
import type { ChatConversationStatus, ChatMessage } from "@/api/types";
import { usePolling } from "@/hooks/usePolling";
import { toApiError } from "@/lib/api";

/** Clé localStorage de la session visiteur (API §6 ter) : `{ id, token }`. */
export const CHAT_SESSION_KEY = "chat_session";

/** Délais (ms) : polling fenêtre ouverte / en arrière-plan, ping de présence. */
export const CHAT_POLL_VISIBLE_MS = 4000;
export const CHAT_POLL_BACKGROUND_MS = 20000;
export const CHAT_PING_MS = 12000;

export const CHAT_TEXT = {
  welcome: "👋 Salut ! Écris-moi ici, je te réponds directement.",
  subtitle: "Répond généralement rapidement",
  placeholder: "Écris ton message…",
  contactHint: "Laisse ton e-mail si tu veux une réponse même après avoir fermé la page",
  rateLimited: "Doucement ! Réessaie dans un instant.",
  networkError: "Message non envoyé. Réessayer",
  closed: "Cette discussion est terminée.",
  newConversation: "Nouvelle discussion",
} as const;

export type PendingMessage = {
  localId: string;
  text: string;
  state: "sending" | "failed";
  /** Message d'erreur affiché sous la bulle en échec. */
  error?: string;
  createdAt: string;
};

type ChatState = {
  session: ChatSession | null;
  messages: ChatMessage[];
  pending: PendingMessage[];
  status: ChatConversationStatus;
  /** Réponses de Ressane arrivées pendant qu'aucune vue (widget, app) n'était ouverte. */
  unread: number;
  /** Nombre de vues de chat ouvertes (widget déplié, fenêtre Messages). */
  views: number;
  /** Historique chargé après restauration de session (évite de compter l'historique comme non lu). */
  hydrated: boolean;
  contact: { name: string; email: string };
  send: (text: string) => Promise<void>;
  retry: (localId: string) => Promise<void>;
  discard: (localId: string) => void;
  poll: (signal?: AbortSignal) => Promise<void>;
  ping: () => Promise<void>;
  /** « Nouvelle discussion » : oublie la session (le prochain envoi en crée une). */
  reset: () => void;
  setContact: (contact: Partial<{ name: string; email: string }>) => void;
  /** Déclare une vue ouverte ; renvoie la fonction de fermeture. */
  openView: () => () => void;
};

function readSession(): ChatSession | null {
  try {
    const raw = localStorage.getItem(CHAT_SESSION_KEY);
    if (!raw) return null;
    const value: unknown = JSON.parse(raw);
    if (
      typeof value === "object" &&
      value !== null &&
      typeof (value as ChatSession).id === "string" &&
      typeof (value as ChatSession).token === "string"
    ) {
      return value as ChatSession;
    }
  } catch {
    // Stockage indisponible ou corrompu : pas de session.
  }
  return null;
}

function writeSession(session: ChatSession | null): void {
  try {
    if (session) localStorage.setItem(CHAT_SESSION_KEY, JSON.stringify(session));
    else localStorage.removeItem(CHAT_SESSION_KEY);
  } catch {
    // Navigation privée : la discussion reste valable jusqu'au rechargement.
  }
}

/** Fusion dédoublonnée par `id`, triée par `id` croissant. */
export function mergeMessages(current: ChatMessage[], incoming: ChatMessage[]): ChatMessage[] {
  if (incoming.length === 0) return current;
  const byId = new Map(current.map((m) => [m.id, m]));
  for (const message of incoming) byId.set(message.id, message);
  return [...byId.values()].sort((a, b) => a.id - b.id);
}

let localCounter = 0;

export const useChatStore = create<ChatState>()((set, get) => {
  const forgetSession = () => {
    writeSession(null);
    set({ session: null, messages: [], status: "open", unread: 0, hydrated: true });
  };

  const deliver = async (pending: PendingMessage) => {
    const { session, contact } = get();
    try {
      if (!session) {
        const result = await startConversation({
          message: pending.text,
          name: contact.name.trim() || null,
          email: contact.email.trim() || null,
          website: "",
        });
        const next = { id: result.conversation.id, token: result.visitorToken };
        writeSession(next);
        set((s) => ({
          session: next,
          hydrated: true,
          status: result.conversation.status,
          messages: mergeMessages([], result.messages),
          pending: s.pending.filter((p) => p.localId !== pending.localId),
        }));
      } else {
        const message = await sendVisitorMessage(session, pending.text);
        set((s) => ({
          messages: mergeMessages(s.messages, [message]),
          pending: s.pending.filter((p) => p.localId !== pending.localId),
        }));
      }
    } catch (err) {
      const error = toApiError(err);
      if (error.code === "CONVERSATION_CLOSED") {
        set((s) => ({ status: "closed", pending: s.pending.filter((p) => p.localId !== pending.localId) }));
        return;
      }
      if (error.status === 404) forgetSession();
      const message =
        error.code === "RATE_LIMITED"
          ? CHAT_TEXT.rateLimited
          : error.code === "VALIDATION_ERROR"
            ? (error.details?.[0]?.message ?? error.message)
            : CHAT_TEXT.networkError;
      set((s) => ({
        pending: s.pending.map((p) => (p.localId === pending.localId ? { ...p, state: "failed", error: message } : p)),
      }));
    }
  };

  return {
    session: readSession(),
    messages: [],
    pending: [],
    status: "open",
    unread: 0,
    views: 0,
    hydrated: false,
    contact: { name: "", email: "" },

    send: async (raw) => {
      const text = raw.trim();
      if (!text || get().status === "closed") return;
      const pending: PendingMessage = {
        localId: `local-${++localCounter}`,
        text,
        state: "sending",
        createdAt: new Date().toISOString(),
      };
      set((s) => ({ pending: [...s.pending, pending] }));
      await deliver(pending);
    },

    retry: async (localId) => {
      const target = get().pending.find((p) => p.localId === localId);
      if (!target) return;
      const pending = { ...target, state: "sending" as const, error: undefined };
      set((s) => ({ pending: s.pending.map((p) => (p.localId === localId ? pending : p)) }));
      await deliver(pending);
    },

    discard: (localId) => set((s) => ({ pending: s.pending.filter((p) => p.localId !== localId) })),

    poll: async (signal) => {
      const { session } = get();
      if (!session) return;
      try {
        // 100 messages max par appel : on rappelle tant que la page est pleine.
        for (let round = 0; round < 10; round += 1) {
          const after = get().messages.at(-1)?.id ?? 0;
          const result = await fetchVisitorMessages(session, after, signal);
          if (get().session?.id !== session.id) return;
          const known = new Set(get().messages.map((m) => m.id));
          const fresh = result.messages.filter((m) => !known.has(m.id) && m.sender === "admin").length;
          set((s) => ({
            status: result.status,
            messages: mergeMessages(s.messages, result.messages),
            unread: s.hydrated && s.views === 0 ? s.unread + fresh : s.unread,
          }));
          if (result.messages.length < 100) break;
        }
        set({ hydrated: true });
      } catch (err) {
        const error = toApiError(err);
        if (error.status === 404) forgetSession();
      }
    },

    ping: async () => {
      const { session } = get();
      if (!session) return;
      try {
        await pingConversation(session);
      } catch (err) {
        if (toApiError(err).status === 404) forgetSession();
      }
    },

    reset: () => {
      writeSession(null);
      set({ session: null, messages: [], pending: [], status: "open", unread: 0, hydrated: true });
    },

    setContact: (contact) => set((s) => ({ contact: { ...s.contact, ...contact } })),

    openView: () => {
      set((s) => ({ views: s.views + 1, unread: 0 }));
      return () => set((s) => ({ views: Math.max(0, s.views - 1) }));
    },
  };
});

/** Vue de chat ouverte (widget déplié ou fenêtre Messages) : remet les non-lus à zéro, active le polling rapide. */
export function useChatView(active = true): void {
  const openView = useChatStore((s) => s.openView);
  useEffect(() => (active ? openView() : undefined), [active, openView]);
}

/**
 * Polling UNIQUE du chat visiteur (monté une fois dans App) : 4 s si une vue est ouverte, 20 s sinon,
 * arrêt si l'onglet est masqué ou la discussion fermée ; ping de présence toutes les 12 s si une vue est ouverte.
 */
export function useChatEngine(): void {
  const hasSession = useChatStore((s) => s.session !== null);
  const open = useChatStore((s) => s.status === "open");
  const viewing = useChatStore((s) => s.views > 0);
  const poll = useChatStore((s) => s.poll);
  const ping = useChatStore((s) => s.ping);

  usePolling((signal) => poll(signal), viewing ? CHAT_POLL_VISIBLE_MS : CHAT_POLL_BACKGROUND_MS, {
    enabled: hasSession && open,
  });
  usePolling(() => ping(), CHAT_PING_MS, { enabled: hasSession && open && viewing });
}

import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { ArrowUp, Lock, LockOpen, Trash2, UserPlus } from "lucide-react";
import { deleteConversation, fetchInbox, fetchThread, replyToConversation, updateConversation } from "@/api/chat";
import { createProspect } from "@/api/prospects";
import type { ChatConversationSummary, ChatInbox, ChatMessage } from "@/api/types";
import { Badge, Button, EmptyState, ErrorState, LoadingState, SegmentedControl, cn } from "@/components/ui";
import { usePolling } from "@/hooks/usePolling";
import { toApiError, type ApiError } from "@/lib/api";
import { useAdminChatStore } from "@/store/adminChat";
import { mergeMessages } from "@/store/chat";
import { confirmDialog } from "@/store/confirm";
import { toast } from "@/store/toasts";
import { formatDateTime, formatShortDate } from "../../shared/format";
import type { AdminSectionProps } from "../types";

/** Polling admin (API §6 ter) : liste 10 s quand la section est affichée, conversation ouverte 4 s. */
const INBOX_POLL_MS = 10_000;
const THREAD_POLL_MS = 4_000;
const MAX_LENGTH = 2000;

type Filter = "all" | "open" | "closed";

const timeFormat = new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit" });

const visitorName = (c: ChatConversationSummary) => c.name ?? c.email ?? "Visiteur anonyme";

function PresenceDot({ online, className }: { online: boolean; className?: string }) {
  return (
    <span
      role="img"
      aria-label={online ? "En ligne" : "Hors ligne"}
      className={cn(
        "inline-block h-2 w-2 shrink-0 rounded-full",
        online ? "bg-available shadow-[0_0_6px_rgb(34_197_94/0.8)]" : "bg-white/25",
        className,
      )}
    />
  );
}

/** Fil d'une conversation : messages (polling 4 s avec curseur `after`), réponse, lu, fermer, supprimer. */
function Thread({
  summary,
  onChanged,
  onDeleted,
}: {
  summary: ChatConversationSummary;
  onChanged: () => void;
  onDeleted: () => void;
}) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [conversation, setConversation] = useState(summary);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState<ApiError | null>(null);
  const [draft, setDraft] = useState("");
  const [sendError, setSendError] = useState<string | null>(null);
  const [busy, setBusy] = useState<"send" | "status" | "delete" | "prospect" | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const messagesRef = useRef<ChatMessage[]>([]);
  const errorId = `chat-reply-error-${summary.id}`;

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  const markRead = async () => {
    try {
      setConversation(await updateConversation(summary.id, { read: true }));
      onChanged();
    } catch {
      // Non bloquant : sera retenté au prochain message.
    }
  };

  usePolling(async (signal) => {
    try {
      let unreadArrived = false;
      for (let round = 0; round < 10; round += 1) {
        const after = messagesRef.current.at(-1)?.id ?? 0;
        const result = await fetchThread(summary.id, after, signal);
        setConversation(result.conversation);
        const merged = mergeMessages(messagesRef.current, result.messages);
        messagesRef.current = merged;
        setMessages(merged);
        if (result.messages.some((m) => m.sender === "visitor")) unreadArrived = true;
        if (result.messages.length < 100) break;
      }
      setLoaded(true);
      setLoadError(null);
      // Ouvrir la conversation (ou y recevoir un message) la marque comme lue.
      if (unreadArrived || !loaded) void markRead();
    } catch (err) {
      const error = toApiError(err);
      if (error.code === "ABORTED") return;
      if (error.status === 404) onDeleted();
      else setLoadError(error);
    }
  }, THREAD_POLL_MS);

  useLayoutEffect(() => {
    const list = listRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [messages.length]);

  const closed = conversation.status === "closed";

  const send = async () => {
    const text = draft.trim();
    if (!text || closed) return;
    setBusy("send");
    setSendError(null);
    try {
      const message = await replyToConversation(summary.id, text);
      const merged = mergeMessages(messagesRef.current, [message]);
      messagesRef.current = merged;
      setMessages(merged);
      setDraft("");
      onChanged();
    } catch (err) {
      const error = toApiError(err);
      setSendError(
        error.code === "CONVERSATION_CLOSED"
          ? "Cette discussion est fermée : rouvrez-la pour répondre."
          : (error.details?.[0]?.message ?? error.message),
      );
    } finally {
      setBusy(null);
    }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      void send();
    }
  };

  const toggleStatus = async () => {
    setBusy("status");
    try {
      const next = await updateConversation(summary.id, { status: closed ? "open" : "closed" });
      setConversation(next);
      toast.success(next.status === "closed" ? "Discussion fermée" : "Discussion rouverte");
      onChanged();
    } catch (err) {
      toast.error("Action impossible", toApiError(err).message);
    } finally {
      setBusy(null);
    }
  };

  const remove = async () => {
    const ok = await confirmDialog({
      title: "Supprimer cette discussion ?",
      message: "La conversation et tous ses messages seront définitivement supprimés.",
      confirmLabel: "Supprimer",
      danger: true,
    });
    if (!ok) return;
    setBusy("delete");
    try {
      await deleteConversation(summary.id);
      toast.success("Discussion supprimée");
      onDeleted();
    } catch (err) {
      toast.error("Suppression impossible", toApiError(err).message);
      setBusy(null);
    }
  };

  const toProspect = async () => {
    if (!conversation.email) return;
    setBusy("prospect");
    try {
      const transcript = messages
        .filter((m) => m.sender === "visitor")
        .map((m) => `- ${m.text}`)
        .join("\n");
      await createProspect({
        name: visitorName(conversation).slice(0, 120),
        email: conversation.email,
        source: "website",
        status: "new",
        notes: `Discussion du chat — ${formatDateTime(conversation.createdAt)}\n\n${transcript}`.slice(0, 10000),
      });
      toast.success("Prospect créé", visitorName(conversation));
    } catch (err) {
      toast.error("Création impossible", toApiError(err).message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="flex h-full min-h-0 flex-col" data-testid="chat-admin-thread">
      <header className="flex shrink-0 flex-wrap items-center gap-3 border-b border-white/[0.07] px-5 py-3">
        <div className="min-w-0 flex-1">
          <h2 className="flex items-center gap-2 truncate text-[14px] font-semibold text-white">
            <PresenceDot online={conversation.visitorOnline} />
            {visitorName(conversation)}
            {closed && <Badge tone="neutral">Fermée</Badge>}
          </h2>
          <p className="truncate text-[11.5px] text-white/55">
            {conversation.email ?? "E-mail non communiqué"} · {conversation.visitorOnline ? "En ligne" : "Hors ligne"} ·
            commencée le {formatDateTime(conversation.createdAt)}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {conversation.email && (
            <Button
              size="sm"
              variant="ghost"
              icon={<UserPlus size={13} aria-hidden="true" />}
              disabled={busy !== null}
              onClick={() => void toProspect()}
              data-testid="chat-admin-prospect"
            >
              Créer un prospect
            </Button>
          )}
          <Button
            size="sm"
            icon={closed ? <LockOpen size={13} aria-hidden="true" /> : <Lock size={13} aria-hidden="true" />}
            disabled={busy !== null}
            onClick={() => void toggleStatus()}
            data-testid="chat-admin-toggle-status"
          >
            {closed ? "Rouvrir" : "Fermer"}
          </Button>
          <Button
            size="sm"
            variant="danger"
            icon={<Trash2 size={13} aria-hidden="true" />}
            disabled={busy !== null}
            onClick={() => void remove()}
            data-testid="chat-admin-delete"
          >
            Supprimer
          </Button>
        </div>
      </header>

      <div
        ref={listRef}
        role="log"
        aria-live="polite"
        aria-relevant="additions"
        aria-label={`Messages de ${visitorName(conversation)}`}
        className="flex min-h-0 flex-1 flex-col gap-[3px] overflow-y-auto px-5 py-4 select-text"
        data-testid="chat-admin-messages"
      >
        {!loaded && !loadError && <LoadingState />}
        {loadError && !loaded && <ErrorState error={loadError} />}
        {loaded && messages.length === 0 && (
          <p className="m-auto text-[12.5px] text-white/55">Aucun message pour l'instant.</p>
        )}
        {messages.map((message, index) => {
          const mine = message.sender === "admin";
          const previous = messages[index - 1];
          const newGroup = !previous || previous.sender !== message.sender;
          return (
            <div
              key={message.id}
              className={cn("flex flex-col", newGroup && index > 0 && "mt-2.5")}
              data-testid={`chat-admin-message-${message.id}`}
              data-sender={message.sender}
            >
              <div
                className={cn(
                  "max-w-[75%] rounded-[18px] px-3 py-[7px] text-[13.5px] leading-snug break-words whitespace-pre-wrap",
                  mine ? "self-end bg-mac-accent text-white" : "self-start bg-mac-bubble text-white/95",
                )}
              >
                <span className="sr-only">{mine ? "Vous : " : `${visitorName(conversation)} : `}</span>
                {message.text}
              </div>
              <span className={cn("mt-0.5 px-1 text-[10.5px] text-white/60", mine ? "self-end" : "self-start")}>
                {timeFormat.format(new Date(message.createdAt))}
              </span>
            </div>
          );
        })}
      </div>

      <form
        className="shrink-0 border-t border-white/[0.07] px-4 pt-2.5 pb-3"
        onSubmit={(event) => {
          event.preventDefault();
          void send();
        }}
      >
        {sendError && (
          <p id={errorId} role="alert" className="mb-1.5 text-[12px] text-[#ff8a84]">
            {sendError}
          </p>
        )}
        <div className="flex items-end gap-2">
          <label htmlFor={`chat-reply-${summary.id}`} className="sr-only">
            Répondre à {visitorName(conversation)}
          </label>
          <textarea
            id={`chat-reply-${summary.id}`}
            rows={2}
            value={draft}
            maxLength={MAX_LENGTH}
            disabled={closed}
            aria-describedby={sendError ? errorId : undefined}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={onKeyDown}
            placeholder={closed ? "Discussion fermée — rouvrez-la pour répondre" : "Votre réponse…"}
            data-testid="chat-admin-input"
            className="min-h-[36px] flex-1 resize-none rounded-[12px] bg-white/[0.04] px-3 py-2 text-[13.5px] text-white shadow-[inset_0_0_0_1px_rgb(255_255_255/0.16)] placeholder:text-white/40 focus:shadow-[inset_0_0_0_1.5px_rgb(10_132_255/0.9)] focus-visible:outline-none disabled:opacity-50"
          />
          <button
            type="submit"
            disabled={!draft.trim() || closed || busy === "send"}
            aria-label="Envoyer la réponse"
            data-testid="chat-admin-send"
            className="grid h-[34px] w-[34px] shrink-0 place-items-center rounded-full bg-mac-accent text-white disabled:opacity-30"
          >
            <ArrowUp size={17} strokeWidth={2.6} aria-hidden="true" />
          </button>
        </div>
      </form>
    </div>
  );
}

/**
 * Admin > Chat (API §6 ter) : conversations avec non-lus d'abord, présence du visiteur, réponse, lu automatique,
 * fermer / rouvrir, supprimer, créer un prospect. Liste rafraîchie toutes les 10 s ; badge `unreadTotal`.
 */
export function ChatAdmin({ route, navigate }: AdminSectionProps) {
  const [inbox, setInbox] = useState<ChatInbox | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const setUnreadTotal = useAdminChatStore((s) => s.setUnreadTotal);
  const setInboxOpen = useAdminChatStore((s) => s.setInboxOpen);
  const selectedId = route[0];

  // La section affichée remplace le polling du badge (30 s) par le sien (10 s).
  useEffect(() => {
    setInboxOpen(true);
    return () => setInboxOpen(false);
  }, [setInboxOpen]);

  const load = async (signal?: AbortSignal) => {
    try {
      const result = await fetchInbox(signal, 100);
      setInbox(result);
      setUnreadTotal(result.unreadTotal);
      setError(null);
    } catch (err) {
      const apiError = toApiError(err);
      if (apiError.code !== "ABORTED") setError(apiError);
    }
  };

  usePolling((signal) => load(signal), INBOX_POLL_MS, { enabled: true });

  const all = inbox?.items ?? [];
  const items = filter === "all" ? all : all.filter((c) => c.status === filter);
  const selected = all.find((c) => c.id === selectedId);

  return (
    <div className="grid h-full grid-cols-[minmax(240px,320px)_minmax(0,1fr)]" data-testid="admin-chat">
      <div className="flex min-h-0 flex-col border-r border-white/[0.07]">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-4 pb-3">
          <h1 className="flex items-center gap-2 text-[18px] font-bold tracking-tight text-white">
            Chat
            {(inbox?.unreadTotal ?? 0) > 0 && (
              <span
                className="rounded-full bg-[#ff453a] px-1.5 text-[11px] font-semibold text-white tabular-nums"
                data-testid="chat-admin-unread-total"
              >
                <span className="sr-only">Non lus : </span>
                {inbox?.unreadTotal}
              </span>
            )}
          </h1>
          <SegmentedControl<Filter>
            label="Filtrer les discussions"
            value={filter}
            onChange={setFilter}
            options={[
              { value: "all", label: "Toutes" },
              { value: "open", label: "Ouvertes" },
              { value: "closed", label: "Fermées" },
            ]}
          />
        </div>
        <div className="relative min-h-0 flex-1 overflow-y-auto">
          {!inbox && !error ? (
            <LoadingState />
          ) : error && !inbox ? (
            <ErrorState error={error} onRetry={() => load()} />
          ) : items.length === 0 ? (
            <EmptyState
              title="Aucune discussion"
              message="Les messages des visiteurs arriveront ici."
              illustration={null}
            />
          ) : (
            <ul className="flex flex-col px-2 pb-4" data-testid="chat-admin-list">
              {items.map((c) => {
                const active = c.id === selectedId;
                return (
                  <li key={c.id}>
                    <button
                      type="button"
                      onClick={() => navigate([c.id])}
                      aria-current={active ? "true" : undefined}
                      data-testid={`chat-admin-item-${c.id}`}
                      className={cn(
                        "relative w-full rounded-lg px-3 py-2.5 pl-6 text-left transition-colors outline-none focus-visible:ring-2 focus-visible:ring-mac-blue/80",
                        active ? "bg-mac-accent" : "hover:bg-white/[0.06]",
                      )}
                    >
                      <PresenceDot online={c.visitorOnline} className="absolute top-[17px] left-2" />
                      <div className="flex items-baseline justify-between gap-2">
                        <span
                          className={cn(
                            "truncate text-[13px]",
                            c.unreadCount > 0 ? "font-semibold text-white" : "text-white/85",
                          )}
                        >
                          {visitorName(c)}
                        </span>
                        <span className="shrink-0 text-[11px] text-white/55">{formatShortDate(c.lastMessageAt)}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <p className="min-w-0 flex-1 truncate text-[12px] text-white/60">
                          {c.lastMessageSender === "admin" && "Vous : "}
                          {c.lastMessagePreview ?? "—"}
                        </p>
                        {c.status === "closed" && (
                          <Lock size={11} className="shrink-0 text-white/60" aria-label="Fermée" />
                        )}
                        {c.unreadCount > 0 && (
                          <span className="min-w-[18px] rounded-full bg-[#ff453a] px-1.5 text-center text-[11px] font-semibold text-white tabular-nums">
                            <span className="sr-only">Non lus : </span>
                            {c.unreadCount}
                          </span>
                        )}
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
      <div className="relative min-h-0">
        {selected ? (
          <Thread
            key={selected.id}
            summary={selected}
            onChanged={() => void load()}
            onDeleted={() => {
              navigate([]);
              void load();
            }}
          />
        ) : (
          <EmptyState
            title={selectedId && inbox ? "Discussion introuvable" : "Aucune discussion sélectionnée"}
            message="Choisissez une discussion dans la liste."
            illustration={null}
          />
        )}
      </div>
    </div>
  );
}

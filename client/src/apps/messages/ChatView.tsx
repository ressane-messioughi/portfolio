import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { m } from "framer-motion";
import { ArrowUp, CircleAlert } from "lucide-react";
import { useListItemMotion } from "@/animations";
import type { ChatMessage } from "@/api/types";
import { cn } from "@/components/ui";
import { profile } from "@/content/profile";
import { CHAT_TEXT, useChatStore, type PendingMessage } from "@/store/chat";
import { Avatar } from "../shared/Avatar";

const MAX_LENGTH = 2000;
/** Écart (ms) au-delà duquel un nouvel horodatage est affiché entre deux bulles. */
const GROUP_GAP_MS = 15 * 60 * 1000;

const dayTime = new Intl.DateTimeFormat("fr-FR", { weekday: "long", hour: "2-digit", minute: "2-digit" });
const fullDate = new Intl.DateTimeFormat("fr-FR", {
  day: "numeric",
  month: "long",
  hour: "2-digit",
  minute: "2-digit",
});

function stamp(iso: string): string {
  const date = new Date(iso);
  const now = new Date();
  const sameDay = date.toDateString() === now.toDateString();
  if (sameDay) return `Aujourd'hui ${date.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}`;
  const days = (now.getTime() - date.getTime()) / 86_400_000;
  const text = days < 6 ? dayTime.format(date) : fullDate.format(date);
  return text.charAt(0).toUpperCase() + text.slice(1);
}

type Item = { kind: "message"; message: ChatMessage } | { kind: "pending"; pending: PendingMessage };

function Bubble({
  mine,
  text,
  first,
  last,
  dim,
  index,
}: {
  mine: boolean;
  text: string;
  first: boolean;
  last: boolean;
  dim?: boolean;
  index: number;
}) {
  const appear = useListItemMotion(Math.min(index, 3));
  return (
    <m.div
      {...appear}
      className={cn(
        "max-w-[78%] px-3 py-[7px] text-[13.5px] leading-snug break-words whitespace-pre-wrap",
        mine ? "self-end bg-mac-accent text-white" : "self-start bg-mac-bubble text-white/95",
        "rounded-[18px]",
        mine && !last && "rounded-br-[6px]",
        mine && !first && "rounded-tr-[6px]",
        !mine && !last && "rounded-bl-[6px]",
        !mine && !first && "rounded-tl-[6px]",
        dim && "opacity-60",
      )}
    >
      {text}
    </m.div>
  );
}

/**
 * Conversation directe avec Ressane (app Messages, bureau et mobile).
 * Aucun bot : le premier envoi crée la conversation (store/chat.ts).
 */
export function ChatView() {
  const session = useChatStore((s) => s.session);
  const messages = useChatStore((s) => s.messages);
  const pending = useChatStore((s) => s.pending);
  const status = useChatStore((s) => s.status);
  const contact = useChatStore((s) => s.contact);
  const send = useChatStore((s) => s.send);
  const retry = useChatStore((s) => s.retry);
  const reset = useChatStore((s) => s.reset);
  const setContact = useChatStore((s) => s.setContact);
  const [draft, setDraft] = useState("");
  const [showContact, setShowContact] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const closed = status === "closed";

  const items: Item[] = [
    ...messages.map((message): Item => ({ kind: "message", message })),
    ...pending.map((p): Item => ({ kind: "pending", pending: p })),
  ];
  const lastVisitorId = [...messages].reverse().find((m) => m.sender === "visitor")?.id;
  const deliveredVisible = lastVisitorId !== undefined && messages.at(-1)?.sender === "visitor" && pending.length === 0;

  // Défilement automatique vers le bas à chaque nouveau message.
  useLayoutEffect(() => {
    const list = listRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [items.length]);

  useEffect(() => {
    if (!closed) inputRef.current?.focus({ preventScroll: true });
  }, [closed]);

  // Champ qui s'agrandit avec le texte (4 lignes max).
  useLayoutEffect(() => {
    const input = inputRef.current;
    if (!input) return;
    input.style.height = "auto";
    input.style.height = `${Math.min(input.scrollHeight, 96)}px`;
  }, [draft]);

  const submit = () => {
    const text = draft.trim();
    if (!text || closed) return;
    setDraft("");
    void send(text);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      submit();
    }
  };

  return (
    <div className="flex h-full min-h-0 flex-col" data-testid="chat-view">
      <header
        className={cn("flex shrink-0 flex-col items-center border-b border-white/[0.07] select-none", "pt-4 pb-3")}
        data-testid="chat-header"
      >
        <span className="relative">
          <Avatar size={52} />
          {profile.available && (
            <span className="absolute right-0 bottom-0 h-3 w-3 rounded-full bg-available ring-2 ring-[#1e1e1e]" />
          )}
        </span>
        <p className="mt-1.5 text-[13px] font-semibold text-white">{profile.name}</p>
        <p className="text-[11px] text-white/60">{CHAT_TEXT.subtitle}</p>
      </header>

      <div
        ref={listRef}
        className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain px-3 py-3 select-text"
        data-testid="chat-messages"
        role="log"
        aria-live="polite"
        aria-relevant="additions"
        aria-label={`Messages avec ${profile.name}`}
      >
        {items.length === 0 && (
          <div className="flex flex-col gap-1" data-testid="chat-welcome">
            <p className="mb-1 pl-3 text-[11px] text-white/65">Ressane</p>
            <div className="max-w-[78%] self-start rounded-[18px] bg-mac-bubble px-3 py-[7px] text-[13.5px] text-white/95">
              {CHAT_TEXT.welcome}
            </div>
          </div>
        )}
        {items.map((item, index) => {
          const previous = items[index - 1];
          const next = items[index + 1];
          const senderOf = (it: Item | undefined) =>
            it === undefined ? null : it.kind === "pending" ? "visitor" : it.message.sender;
          const timeOf = (it: Item) => (it.kind === "pending" ? it.pending.createdAt : it.message.createdAt);
          const sender = senderOf(item);
          const mine = sender === "visitor";
          const showStamp =
            !previous || new Date(timeOf(item)).getTime() - new Date(timeOf(previous)).getTime() > GROUP_GAP_MS;
          const first = showStamp || senderOf(previous) !== sender;
          const last = !next || senderOf(next) !== sender;
          return (
            <div key={item.kind === "pending" ? item.pending.localId : item.message.id} className="flex flex-col">
              {showStamp && (
                <p className="my-2 text-center text-[11px] text-white/55 select-none">{stamp(timeOf(item))}</p>
              )}
              {first && !mine && <p className="mt-1 mb-0.5 pl-3 text-[11px] text-white/55">Ressane</p>}
              <div
                className={cn("flex flex-col", first ? "mt-1" : "mt-[2px]")}
                data-testid={item.kind === "pending" ? "chat-pending" : `chat-message-${item.message.id}`}
                data-sender={sender ?? undefined}
              >
                <Bubble
                  mine={mine}
                  text={item.kind === "pending" ? item.pending.text : item.message.text}
                  first={first}
                  last={last}
                  dim={item.kind === "pending" && item.pending.state === "sending"}
                  index={index}
                />
                {item.kind === "pending" && item.pending.state === "sending" && (
                  <p className="mt-0.5 self-end pr-1 text-[10.5px] text-white/55">Envoi…</p>
                )}
                {item.kind === "pending" && item.pending.state === "failed" && (
                  <button
                    type="button"
                    onClick={() => void retry(item.pending.localId)}
                    className="mt-0.5 flex items-center gap-1 self-end pr-1 text-[11px] text-[#ff6961] hover:underline"
                    data-testid="chat-retry"
                  >
                    <CircleAlert size={12} aria-hidden="true" /> {item.pending.error ?? CHAT_TEXT.networkError}
                  </button>
                )}
                {item.kind === "message" && item.message.id === lastVisitorId && deliveredVisible && (
                  <p className="mt-0.5 self-end pr-1 text-[10.5px] text-white/55" data-testid="chat-delivered">
                    Distribué
                  </p>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {closed ? (
        <div className="shrink-0 border-t border-white/[0.07] px-4 py-3 text-center" data-testid="chat-closed">
          <p className="text-[12.5px] text-white/60">{CHAT_TEXT.closed}</p>
          <button
            type="button"
            onClick={reset}
            className="mt-2 rounded-full bg-mac-accent px-3.5 py-1 text-[12.5px] font-medium text-white hover:brightness-110"
            data-testid="chat-new"
          >
            {CHAT_TEXT.newConversation}
          </button>
        </div>
      ) : (
        <div className="shrink-0 border-t border-white/[0.07] px-3 pt-2 pb-3">
          {!session &&
            (showContact ? (
              <div className="mb-2 grid grid-cols-2 gap-1.5" data-testid="chat-contact">
                <input
                  value={contact.name}
                  onChange={(event) => setContact({ name: event.target.value })}
                  placeholder="Ton nom (facultatif)"
                  maxLength={80}
                  aria-label="Nom (facultatif)"
                  aria-describedby="chat-contact-hint"
                  data-testid="chat-name"
                  className="h-7 rounded-[7px] bg-white/[0.07] px-2.5 text-[12px] text-white placeholder:text-white/35 focus:shadow-[0_0_0_3px_rgb(10_132_255/0.5)] focus-visible:outline-none"
                />
                <input
                  value={contact.email}
                  onChange={(event) => setContact({ email: event.target.value })}
                  placeholder="Ton e-mail (facultatif)"
                  type="email"
                  maxLength={254}
                  aria-label="E-mail (facultatif)"
                  aria-describedby="chat-contact-hint"
                  data-testid="chat-email"
                  className="h-7 rounded-[7px] bg-white/[0.07] px-2.5 text-[12px] text-white placeholder:text-white/35 focus:shadow-[0_0_0_3px_rgb(10_132_255/0.5)] focus-visible:outline-none"
                />
                <p id="chat-contact-hint" className="col-span-2 text-[10.5px] leading-snug text-white/55">
                  {CHAT_TEXT.contactHint}
                </p>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setShowContact(true)}
                className="mb-1.5 text-[11px] text-white/60 hover:text-white/75"
                data-testid="chat-contact-toggle"
              >
                Ajouter mon e-mail pour être recontacté
              </button>
            ))}
          <div className="flex items-end gap-2">
            <textarea
              ref={inputRef}
              rows={1}
              value={draft}
              maxLength={MAX_LENGTH}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={onKeyDown}
              placeholder={CHAT_TEXT.placeholder}
              aria-label={`Message à ${profile.name}`}
              data-testid="chat-input"
              className="min-h-[30px] flex-1 resize-none rounded-[15px] bg-transparent px-3 py-[5px] text-[13.5px] leading-[20px] text-white shadow-[inset_0_0_0_1px_rgb(255_255_255/0.18)] placeholder:text-white/35 focus:shadow-[inset_0_0_0_1px_rgb(10_132_255/0.8)] focus-visible:outline-none"
            />
            <button
              type="button"
              onClick={submit}
              disabled={!draft.trim()}
              aria-label="Envoyer"
              data-testid="chat-send"
              className="grid h-[30px] w-[30px] shrink-0 place-items-center rounded-full bg-mac-accent text-white transition-opacity disabled:opacity-30"
            >
              <ArrowUp size={16} strokeWidth={2.6} aria-hidden="true" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

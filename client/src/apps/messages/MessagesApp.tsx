import { Search, SquarePen } from "lucide-react";
import { profile } from "@/content/profile";
import { CHAT_TEXT, useChatStore, useChatView } from "@/store/chat";
import { Avatar } from "../shared/Avatar";
import { ChatView } from "./ChatView";

const timeFormat = new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit" });

/** App Messages : une seule conversation, directe avec Ressane (barre latérale + fil). */
export default function MessagesApp() {
  useChatView();
  const last = useChatStore((s) => s.messages.at(-1));
  const reset = useChatStore((s) => s.reset);
  const hasSession = useChatStore((s) => s.session !== null);

  return (
    <div className="@container h-full" data-testid="messages-app">
      <div className="grid h-full grid-cols-1 @[640px]:grid-cols-[240px_minmax(0,1fr)]">
        <aside className="hidden min-h-0 flex-col px-2.5 pb-3 @[640px]:flex" aria-label="Conversations">
          <div className="mb-2.5 flex items-center gap-2">
            <label className="relative block flex-1">
              <Search
                size={13}
                className="pointer-events-none absolute top-1/2 left-2 -translate-y-1/2 text-white/60"
              />
              <input
                disabled
                placeholder="Rechercher"
                aria-label="Rechercher"
                className="h-[26px] w-full rounded-[6px] bg-white/[0.08] pr-2 pl-7 text-[13px] placeholder:text-white/40"
              />
            </label>
            <button
              type="button"
              onClick={reset}
              disabled={!hasSession}
              title={CHAT_TEXT.newConversation}
              aria-label={CHAT_TEXT.newConversation}
              className="rounded-[6px] p-1 text-white/60 hover:bg-white/10 hover:text-white disabled:opacity-30"
              data-testid="messages-new"
            >
              <SquarePen size={16} />
            </button>
          </div>
          <div className="flex items-center gap-2.5 rounded-[9px] bg-mac-accent px-2.5 py-2 text-white">
            <Avatar size={38} className="!ring-0" />
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline justify-between gap-2">
                <span className="truncate text-[13px] font-semibold">{profile.name}</span>
                {last && (
                  <span className="shrink-0 text-[11px] text-white/75">
                    {timeFormat.format(new Date(last.createdAt))}
                  </span>
                )}
              </div>
              <p className="truncate text-[12px] text-white">{last?.text ?? CHAT_TEXT.welcome}</p>
            </div>
          </div>
        </aside>
        <section className="relative min-h-0 bg-mac-window" aria-label={`Discussion avec ${profile.name}`}>
          <ChatView />
        </section>
      </div>
    </div>
  );
}

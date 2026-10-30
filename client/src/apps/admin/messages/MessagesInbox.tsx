import { useEffect, useRef, useState } from "react";
import { Mail, MailOpen, Reply, Trash2, UserPlus } from "lucide-react";
import { MESSAGES_PATH, deleteMessage, markMessageRead } from "@/api/contact";
import { createProspect } from "@/api/prospects";
import type { ContactMessage, Paginated } from "@/api/types";
import { Badge, Button, EmptyState, ErrorState, LoadingState, SegmentedControl, cn } from "@/components/ui";
import { useFetch } from "@/hooks/useFetch";
import { toApiError } from "@/lib/api";
import { confirmDialog } from "@/store/confirm";
import { toast } from "@/store/toasts";
import { formatDateTime, formatShortDate } from "../../shared/format";
import type { AdminSectionProps } from "../types";

type Filter = "all" | "unread";
const PAGE_SIZE = 30;

function MessageDetail({
  message,
  onChanged,
  onDeleted,
  onProspectCreated,
}: {
  message: ContactMessage;
  onChanged: () => void;
  onDeleted: () => void;
  onProspectCreated: () => void;
}) {
  const [busy, setBusy] = useState<"read" | "delete" | "prospect" | null>(null);
  const markedRef = useRef<number | null>(null);

  // Ouvrir un message non lu le marque comme lu.
  useEffect(() => {
    if (message.read || markedRef.current === message.id) return;
    markedRef.current = message.id;
    const mark = async () => {
      try {
        await markMessageRead(message.id, true);
        onChanged();
      } catch {
        // Sans gravité : le bouton « Marquer comme lu » reste disponible.
      }
    };
    void mark();
  }, [message.id, message.read, onChanged]);

  const run = async (kind: "read" | "delete" | "prospect", action: () => Promise<void>) => {
    setBusy(kind);
    try {
      await action();
    } catch (err) {
      toast.error("Action impossible", toApiError(err).message);
    } finally {
      setBusy(null);
    }
  };

  const toggleRead = () =>
    run("read", async () => {
      await markMessageRead(message.id, !message.read);
      onChanged();
    });

  const remove = async () => {
    const ok = await confirmDialog({
      title: "Supprimer ce message ?",
      message: `De ${message.email} — « ${message.subject} »`,
      confirmLabel: "Supprimer",
      danger: true,
    });
    if (!ok) return;
    await run("delete", async () => {
      await deleteMessage(message.id);
      toast.success("Message supprimé");
      onDeleted();
    });
  };

  const toProspect = () =>
    run("prospect", async () => {
      const prospect = await createProspect({
        name: (message.name ?? message.email).slice(0, 120),
        email: message.email,
        source: "contact_form",
        status: "new",
        notes: `**${message.subject}** — reçu le ${formatDateTime(message.createdAt)}\n\n${message.message}`.slice(
          0,
          10000,
        ),
      });
      toast.success("Prospect créé", prospect.name);
      onProspectCreated();
    });

  const replyHref = `mailto:${encodeURIComponent(message.email)}?subject=${encodeURIComponent(`Re: ${message.subject}`)}`;

  return (
    <article className="flex h-full flex-col" data-testid="message-detail">
      <div className="flex flex-wrap items-center gap-1 border-b border-white/[0.07] px-5 py-2">
        <a
          href={replyHref}
          className="inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 text-[12.5px] text-white/80 hover:bg-white/10"
        >
          <Reply size={14} /> Répondre
        </a>
        <Button
          size="sm"
          variant="ghost"
          icon={message.read ? <Mail size={14} /> : <MailOpen size={14} />}
          loading={busy === "read"}
          onClick={toggleRead}
          data-testid="message-toggle-read"
        >
          {message.read ? "Marquer non lu" : "Marquer lu"}
        </Button>
        <Button
          size="sm"
          variant="ghost"
          icon={<UserPlus size={14} />}
          loading={busy === "prospect"}
          onClick={toProspect}
          data-testid="message-to-prospect"
        >
          Créer un prospect
        </Button>
        <Button
          size="sm"
          variant="ghost"
          icon={<Trash2 size={14} />}
          loading={busy === "delete"}
          onClick={remove}
          className="ml-auto hover:!text-[#ff8a84]"
          data-testid="message-delete"
        >
          Supprimer
        </Button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5 select-text">
        <h2 className="text-[18px] font-semibold text-white">{message.subject}</h2>
        <div className="mt-2 flex flex-wrap items-center gap-2 text-[12.5px] text-white/55">
          <span className="text-white/85">{message.name ? `${message.name} <${message.email}>` : message.email}</span>
          <span aria-hidden="true">·</span>
          <time dateTime={message.createdAt}>{formatDateTime(message.createdAt)}</time>
          <Badge tone={message.delivered ? "success" : "neutral"}>
            {message.delivered ? "Transmis par e-mail" : "Non transmis par e-mail"}
          </Badge>
        </div>
        <p className="mt-5 text-[14px] leading-relaxed whitespace-pre-wrap text-white/85">{message.message}</p>
      </div>
    </article>
  );
}

export function MessagesInbox({ route, navigate, onUnreadChange }: AdminSectionProps & { onUnreadChange: () => void }) {
  const [filter, setFilter] = useState<Filter>("all");
  const [page, setPage] = useState(1);
  const { data, loading, error, refetch } = useFetch<Paginated<ContactMessage>>(MESSAGES_PATH, {
    query: { page, limit: PAGE_SIZE, unread: filter === "unread" ? true : undefined },
  });
  const selectedId = route[0];
  const selected = data?.items.find((m) => String(m.id) === selectedId);

  const refresh = async () => {
    await refetch();
    onUnreadChange();
  };

  return (
    <div className="grid h-full grid-cols-[minmax(240px,320px)_minmax(0,1fr)]" data-testid="admin-messages">
      <div className="flex min-h-0 flex-col border-r border-white/[0.07]">
        <div className="flex items-center justify-between gap-2 px-4 pt-4 pb-3">
          <h1 className="text-[18px] font-bold tracking-tight text-white">Messages</h1>
          <SegmentedControl<Filter>
            label="Filtrer les messages"
            value={filter}
            onChange={(value) => {
              setFilter(value);
              setPage(1);
            }}
            options={[
              { value: "all", label: "Tous" },
              { value: "unread", label: "Non lus" },
            ]}
          />
        </div>
        <div className="relative min-h-0 flex-1 overflow-y-auto">
          {loading && !data ? (
            <LoadingState />
          ) : error && !data ? (
            <ErrorState error={error} onRetry={refetch} />
          ) : data && data.items.length === 0 ? (
            <EmptyState
              title={filter === "unread" ? "Aucun message non lu" : "Boîte de réception vide"}
              illustration={null}
            />
          ) : (
            <ul className="flex flex-col px-2 pb-4" data-testid="message-list">
              {data?.items.map((message) => (
                <li key={message.id}>
                  <button
                    type="button"
                    onClick={() => navigate([String(message.id)])}
                    aria-current={String(message.id) === selectedId ? "true" : undefined}
                    data-testid={`message-item-${message.id}`}
                    className={cn(
                      "relative w-full rounded-lg px-3 py-2.5 pl-6 text-left transition-colors",
                      String(message.id) === selectedId ? "bg-mac-accent" : "hover:bg-white/[0.06]",
                    )}
                  >
                    {!message.read && (
                      <span className="absolute top-4 left-2 h-2 w-2 rounded-full bg-accent-soft" aria-label="Non lu" />
                    )}
                    <div className="flex items-baseline justify-between gap-2">
                      <span
                        className={cn(
                          "truncate text-[13px]",
                          message.read ? "text-white/80" : "font-semibold text-white",
                        )}
                      >
                        {message.name ?? message.email}
                      </span>
                      <span className="shrink-0 text-[11px] text-white/60">{formatShortDate(message.createdAt)}</span>
                    </div>
                    <p className="truncate text-[12.5px] text-white/75">{message.subject}</p>
                    <p className="truncate text-[12px] text-white/60">{message.message}</p>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        {data && data.totalPages > 1 && (
          <div className="flex items-center justify-between border-t border-white/[0.07] px-3 py-2">
            <Button size="sm" variant="ghost" disabled={page <= 1} onClick={() => setPage(page - 1)}>
              Précédent
            </Button>
            <span className="text-[11.5px] text-white/60 tabular-nums">
              {data.page} / {data.totalPages}
            </span>
            <Button size="sm" variant="ghost" disabled={page >= data.totalPages} onClick={() => setPage(page + 1)}>
              Suivant
            </Button>
          </div>
        )}
      </div>
      <div className="relative min-h-0">
        {selected ? (
          <MessageDetail
            key={selected.id}
            message={selected}
            onChanged={refresh}
            onDeleted={() => {
              navigate([]);
              void refresh();
            }}
            onProspectCreated={() => undefined}
          />
        ) : (
          <EmptyState
            title="Aucun message sélectionné"
            message="Choisissez un message dans la liste."
            illustration={null}
          />
        )}
      </div>
    </div>
  );
}

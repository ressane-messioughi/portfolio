import { useState } from "react";
import { AppWindow, ArrowLeft, Download, FileText, Globe, SquareTerminal, Trash2 } from "lucide-react";
import { deleteReplay, deleteSession, downloadSessionExport, sessionPath } from "@/api/sessions";
import type { JourneyEvent, SessionDetail as Detail } from "@/api/types";
import { Badge, Button, ErrorState, LoadingState } from "@/components/ui";
import { useFetch } from "@/hooks/useFetch";
import { toApiError } from "@/lib/api";
import { saveBlob } from "@/lib/saveBlob";
import { confirmDialog } from "@/store/confirm";
import { toast } from "@/store/toasts";
import { ReplayPlayer } from "./ReplayPlayer";
import { formatDuration } from "./VisitsChart";
import { BROWSER_LABELS, LAYOUT_LABELS } from "./VisitsStatsTab";
import { VisitorCard } from "./VisitorCard";

const time = new Intl.DateTimeFormat("fr-FR", { timeStyle: "medium" });
const dateTime = new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeStyle: "short" });

function EventLine({ event }: { event: JourneyEvent }) {
  const [icon, text] =
    event.type === "page"
      ? [
          <FileText key="i" size={13} />,
          <span key="t" className="font-mono">
            {event.path}
          </span>,
        ]
      : event.type === "app"
        ? [
            <AppWindow key="i" size={13} />,
            <span key="t">
              {event.action === "open" ? "Ouvre" : "Ferme"} <span className="font-mono">{event.appId}</span>
            </span>,
          ]
        : event.type === "safari"
          ? [
              <Globe key="i" size={13} />,
              <span key="t" className="min-w-0">
                <span className="font-mono break-all">{event.url}</span>
                {event.title && <span className="text-white/55"> — {event.title}</span>}{" "}
                {!event.embeddable && <Badge tone="warning">{event.reason ?? "non affichable"}</Badge>}
              </span>,
            ]
          : [
              <SquareTerminal key="i" size={13} />,
              <span key="t">
                <span className="font-mono">{event.input}</span>{" "}
                {event.resolved ? (
                  <span className="text-white/55">→ {event.resolved}</span>
                ) : (
                  <Badge tone="warning">inconnue</Badge>
                )}
              </span>,
            ];
  return (
    <li className="flex gap-3 py-1.5 text-[12.5px] text-white/85" data-testid="session-event" data-type={event.type}>
      <span className="w-[64px] shrink-0 text-white/55 tabular-nums">{time.format(new Date(event.at))}</span>
      <span className="mt-0.5 shrink-0 text-white/55" aria-hidden="true">
        {icon}
      </span>
      {text}
    </li>
  );
}

/** Détail d'une session : parcours chronologique, replay isolé, export (droit d'accès) et suppression (effacement). */
export function SessionDetail({ id, onBack }: { id: string; onBack: () => void }) {
  const { data, loading, error, refetch } = useFetch<Detail>(sessionPath(id));
  const [busy, setBusy] = useState<"export" | "delete" | "replay" | null>(null);

  const exportJson = async () => {
    setBusy("export");
    try {
      saveBlob(await downloadSessionExport(id), `session-${id}.json`);
    } catch (err) {
      toast.error("Export impossible", toApiError(err).message);
    } finally {
      setBusy(null);
    }
  };
  const remove = async () => {
    const ok = await confirmDialog({
      title: "Supprimer cette session ?",
      message: "Visite, parcours, commandes du Terminal et replay liés seront effacés. Action définitive.",
      confirmLabel: "Supprimer",
      danger: true,
    });
    if (!ok) return;
    setBusy("delete");
    try {
      await deleteSession(id);
      toast.success("Session supprimée");
      onBack();
    } catch (err) {
      toast.error("Suppression impossible", toApiError(err).message);
      setBusy(null);
    }
  };
  const removeReplay = async () => {
    const ok = await confirmDialog({
      title: "Supprimer le replay ?",
      message: "Seul l'enregistrement de l'écran est effacé ; le parcours est conservé.",
      confirmLabel: "Supprimer",
      danger: true,
    });
    if (!ok) return;
    setBusy("replay");
    try {
      await deleteReplay(id);
      toast.success("Replay supprimé");
      await refetch();
    } catch (err) {
      toast.error("Suppression impossible", toApiError(err).message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-4" data-testid="session-detail">
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="ghost" icon={<ArrowLeft size={13} />} onClick={onBack} data-testid="session-back">
          Sessions
        </Button>
        <span className="ml-auto flex gap-2">
          <Button
            size="sm"
            icon={<Download size={13} />}
            loading={busy === "export"}
            disabled={busy !== null}
            onClick={() => void exportJson()}
            data-testid="session-export"
          >
            Exporter (JSON)
          </Button>
          <Button
            size="sm"
            variant="danger"
            icon={<Trash2 size={13} />}
            loading={busy === "delete"}
            disabled={busy !== null}
            onClick={() => void remove()}
            data-testid="session-delete"
          >
            Supprimer la session
          </Button>
        </span>
      </div>
      {loading && !data ? (
        <LoadingState />
      ) : error && !data ? (
        <ErrorState error={error} onRetry={() => void refetch()} />
      ) : data ? (
        <>
          <header>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-mono text-[13px] text-white select-all" data-testid="session-id">
                {data.session.label ? <span className="mr-2 font-sans font-semibold">{data.session.label}</span> : null}
                {data.session.id}
              </h3>
              <VisitorCard session={data.session} />
            </div>
            <p className="mt-0.5 text-[12px] text-white/60">
              {dateTime.format(new Date(data.session.createdAt))} · {LAYOUT_LABELS[data.session.layout]} ·{" "}
              {BROWSER_LABELS[data.session.browser]} · entrée <span className="font-mono">{data.session.path}</span> ·{" "}
              {data.session.referrerHost ?? "accès direct"} · {formatDuration(data.session.durationSec)}
            </p>
          </header>
          {data.session.replay ? (
            <section aria-label="Replay">
              <div className="mb-2 flex items-center justify-between text-[12px] text-white/60">
                <span>
                  Replay · {Math.round(data.session.replay.sizeBytes / 1024)} Ko · {data.session.replay.chunks} morceaux
                </span>
                <Button
                  size="sm"
                  variant="ghost"
                  icon={<Trash2 size={13} />}
                  loading={busy === "replay"}
                  disabled={busy !== null}
                  onClick={() => void removeReplay()}
                  data-testid="replay-delete"
                >
                  Supprimer le replay
                </Button>
              </div>
              <ReplayPlayer key={id} sessionId={id} journey={data.events} />
            </section>
          ) : (
            <p className="text-[12px] text-white/55" data-testid="session-no-replay">
              Aucun replay pour cette session.
            </p>
          )}
          <section aria-label="Parcours">
            <h4 className="mb-1 text-[12.5px] font-semibold text-white/85">Parcours ({data.events.length})</h4>
            {data.events.length === 0 ? (
              <p className="text-[12px] text-white/55">Aucun événement.</p>
            ) : (
              <ol className="divide-y divide-white/[0.05]" data-testid="session-events">
                {data.events.map((event, i) => (
                  <EventLine key={i} event={event} />
                ))}
              </ol>
            )}
          </section>
        </>
      ) : null}
    </div>
  );
}

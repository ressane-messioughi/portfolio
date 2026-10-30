import { useState } from "react";
import { Download, Trash2 } from "lucide-react";
import {
  TERMINAL_HISTORY_PATH,
  deleteTerminalHistory,
  downloadTerminalHistoryCsv,
  historyQuery,
  type HistoryFilters,
} from "@/api/terminalHistory";
import type { Paginated, TerminalHistoryEntry } from "@/api/types";
import { Badge, Button, EmptyState, ErrorState, Input, LoadingState, cn } from "@/components/ui";
import { useFetch } from "@/hooks/useFetch";
import { toApiError } from "@/lib/api";
import { confirmDialog } from "@/store/confirm";
import { useSettingsStore } from "@/store/settings";
import { toast } from "@/store/toasts";
import { SectionHeader } from "../SectionHeader";

const LIMIT = 50;
const dateTime = new Intl.DateTimeFormat("fr-FR", { dateStyle: "short", timeStyle: "medium" });

/** Admin > Historique (API §6 octies, v1.10) : commandes tapées par les visiteurs, reliées à l'id de session. */
export function HistoryAdmin() {
  const retention = useSettingsStore((s) => s.settings.analytics.historyRetentionDays);
  const [filters, setFilters] = useState<HistoryFilters>({ q: "", from: "", to: "", unknown: false });
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState<"export" | "delete" | null>(null);
  const { data, loading, error, refetch } = useFetch<Paginated<TerminalHistoryEntry>>(TERMINAL_HISTORY_PATH, {
    query: { ...historyQuery(filters), page, limit: LIMIT },
  });

  const setFilter = (patch: Partial<HistoryFilters>) => {
    setFilters((f) => ({ ...f, ...patch }));
    setPage(1);
  };
  const hasRange = Boolean(filters.from || filters.to);

  const exportCsv = async () => {
    setBusy("export");
    try {
      const blob = await downloadTerminalHistoryCsv(filters);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "terminal-history.csv";
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      toast.error("Export impossible", toApiError(err).message);
    } finally {
      setBusy(null);
    }
  };

  const remove = async () => {
    const range = hasRange ? { from: filters.from, to: filters.to } : "all";
    const ok = await confirmDialog({
      title: hasRange ? "Supprimer l'historique de cette période ?" : "Supprimer tout l'historique ?",
      message: hasRange
        ? `Entrées du ${filters.from || "début"} au ${filters.to || "aujourd'hui"} (dates incluses). Action définitive.`
        : "Toutes les commandes enregistrées seront supprimées. Action définitive.",
      confirmLabel: "Supprimer",
      danger: true,
    });
    if (!ok) return;
    setBusy("delete");
    try {
      const { deleted } = await deleteTerminalHistory(range);
      toast.success(`${deleted} entrée${deleted > 1 ? "s" : ""} supprimée${deleted > 1 ? "s" : ""}`);
      setPage(1);
      await refetch();
    } catch (err) {
      toast.error("Suppression impossible", toApiError(err).message);
    } finally {
      setBusy(null);
    }
  };

  const items = data?.items ?? [];

  return (
    <div className="flex h-full flex-col" data-testid="admin-section-historique">
      <SectionHeader
        title="Historique du Terminal"
        subtitle={`Commandes des visiteurs · reliées à l'identifiant de session · conservées ${retention} jours.`}
        actions={
          <>
            <Button
              size="sm"
              icon={<Download size={13} />}
              loading={busy === "export"}
              disabled={busy !== null}
              onClick={() => void exportCsv()}
              data-testid="history-export"
            >
              Exporter en CSV
            </Button>
            <Button
              size="sm"
              variant="danger"
              icon={<Trash2 size={13} />}
              loading={busy === "delete"}
              disabled={busy !== null}
              onClick={() => void remove()}
              data-testid="history-delete"
            >
              {hasRange ? "Supprimer la période" : "Tout supprimer"}
            </Button>
          </>
        }
      />
      <div className="flex flex-wrap items-end gap-3 px-6 pb-3" role="search">
        <label className="flex min-w-[200px] flex-1 flex-col gap-1 text-[12px] text-white/65">
          Texte
          <Input
            value={filters.q}
            onChange={(event) => setFilter({ q: event.target.value })}
            placeholder="Rechercher dans les saisies"
            data-testid="history-q"
          />
        </label>
        <label className="flex flex-col gap-1 text-[12px] text-white/65">
          Du
          <Input
            type="date"
            value={filters.from}
            onChange={(event) => setFilter({ from: event.target.value })}
            data-testid="history-from"
          />
        </label>
        <label className="flex flex-col gap-1 text-[12px] text-white/65">
          Au
          <Input
            type="date"
            value={filters.to}
            onChange={(event) => setFilter({ to: event.target.value })}
            data-testid="history-to"
          />
        </label>
        <label className="flex h-[30px] items-center gap-2 text-[12.5px] text-white/80">
          <input
            type="checkbox"
            checked={filters.unknown}
            onChange={(event) => setFilter({ unknown: event.target.checked })}
            className="accent-mac-accent"
            data-testid="history-unknown"
          />
          Commandes inconnues seulement
        </label>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-4">
        {loading && !data ? (
          <LoadingState />
        ) : error && !data ? (
          <ErrorState error={error} onRetry={() => void refetch()} />
        ) : items.length === 0 ? (
          <EmptyState title="Aucune commande" message="Rien ne correspond à ces filtres." />
        ) : (
          <table
            className="w-full table-fixed border-separate border-spacing-0 text-[12.5px]"
            data-testid="history-table"
          >
            <thead className="sticky top-0 bg-mac-window text-left text-[11.5px] text-white/55">
              <tr>
                <th className="w-[150px] border-b border-white/10 py-1.5 pr-3 font-medium">Date</th>
                <th className="border-b border-white/10 py-1.5 pr-3 font-medium">Saisie</th>
                <th className="w-[140px] border-b border-white/10 py-1.5 pr-3 font-medium">Commande</th>
                <th className="w-[96px] border-b border-white/10 py-1.5 font-medium">Session</th>
              </tr>
            </thead>
            <tbody>
              {items.map((entry, i) => (
                <tr key={entry.id} className={cn(i % 2 === 1 && "bg-white/[0.03]")} data-testid="history-row">
                  <td className="py-1.5 pr-3 text-white/65 tabular-nums">
                    {dateTime.format(new Date(entry.createdAt))}
                  </td>
                  <td className="truncate py-1.5 pr-3 font-mono text-white/90" title={entry.input}>
                    {entry.input}
                  </td>
                  <td className="py-1.5 pr-3">
                    {entry.resolved ? (
                      <span className="font-mono text-[#7ee787] [[data-theme=light]_&]:text-[#1a7f37]">
                        {entry.resolved}
                      </span>
                    ) : (
                      <Badge tone="warning">inconnue</Badge>
                    )}
                  </td>
                  <td className="truncate py-1.5 font-mono text-[11px] text-white/60" title={entry.sessionId}>
                    {entry.sessionId.slice(0, 8)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      {data && data.totalPages > 1 && (
        <footer className="flex items-center justify-between border-t border-white/[0.07] px-6 py-2 text-[12px] text-white/60">
          <span>
            {data.total} entrée{data.total > 1 ? "s" : ""} · page {data.page} / {data.totalPages}
          </span>
          <span className="flex gap-2">
            <Button size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} data-testid="history-prev">
              Précédent
            </Button>
            <Button
              size="sm"
              disabled={page >= data.totalPages}
              onClick={() => setPage((p) => p + 1)}
              data-testid="history-next"
            >
              Suivant
            </Button>
          </span>
        </footer>
      )}
    </div>
  );
}

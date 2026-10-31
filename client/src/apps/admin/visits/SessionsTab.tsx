import { useState } from "react";
import { Video } from "lucide-react";
import { SESSIONS_PATH } from "@/api/sessions";
import type { Paginated, SessionSummary } from "@/api/types";
import { Button, EmptyState, ErrorState, Input, LoadingState, Select, cn } from "@/components/ui";
import { useFetch } from "@/hooks/useFetch";
import { formatDuration } from "./VisitsChart";
import { LAYOUT_LABELS, BROWSER_LABELS } from "./VisitsStatsTab";

const LIMIT = 50;
const dateTime = new Intl.DateTimeFormat("fr-FR", { dateStyle: "short", timeStyle: "short" });

/** Admin > Visites > Parcours : sessions (filtres, recherche par id), ouverture du détail. */
export function SessionsTab({ onOpen }: { onOpen: (id: string) => void }) {
  const [filters, setFilters] = useState({ q: "", from: "", to: "", layout: "", hasReplay: "" });
  const [page, setPage] = useState(1);
  const set = (patch: Partial<typeof filters>) => {
    setFilters((f) => ({ ...f, ...patch }));
    setPage(1);
  };
  const { data, loading, error, refetch } = useFetch<Paginated<SessionSummary>>(SESSIONS_PATH, {
    query: {
      q: filters.q.trim() || undefined,
      from: filters.from || undefined,
      to: filters.to || undefined,
      layout: filters.layout || undefined,
      hasReplay: filters.hasReplay || undefined,
      page,
      limit: LIMIT,
    },
  });
  const items = data?.items ?? [];

  return (
    <div className="space-y-3" data-testid="sessions">
      <div className="flex flex-wrap items-end gap-3" role="search">
        <label className="flex min-w-[180px] flex-1 flex-col gap-1 text-[12px] text-white/65">
          Identifiant de session
          <Input
            value={filters.q}
            onChange={(e) => set({ q: e.target.value })}
            placeholder="Début de l'identifiant"
            data-testid="sessions-q"
          />
        </label>
        <label className="flex flex-col gap-1 text-[12px] text-white/65">
          Du
          <Input
            type="date"
            value={filters.from}
            onChange={(e) => set({ from: e.target.value })}
            data-testid="sessions-from"
          />
        </label>
        <label className="flex flex-col gap-1 text-[12px] text-white/65">
          Au
          <Input
            type="date"
            value={filters.to}
            onChange={(e) => set({ to: e.target.value })}
            data-testid="sessions-to"
          />
        </label>
        <label className="flex flex-col gap-1 text-[12px] text-white/65">
          Interface
          <Select
            value={filters.layout}
            onChange={(e) => set({ layout: e.target.value })}
            data-testid="sessions-layout"
          >
            <option value="">Toutes</option>
            {Object.entries(LAYOUT_LABELS).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </Select>
        </label>
        <label className="flex flex-col gap-1 text-[12px] text-white/65">
          Replay
          <Select
            value={filters.hasReplay}
            onChange={(e) => set({ hasReplay: e.target.value })}
            data-testid="sessions-has-replay"
          >
            <option value="">Indifférent</option>
            <option value="true">Avec replay</option>
            <option value="false">Sans replay</option>
          </Select>
        </label>
      </div>
      {loading && !data ? (
        <LoadingState />
      ) : error && !data ? (
        <ErrorState error={error} onRetry={() => void refetch()} />
      ) : items.length === 0 ? (
        <EmptyState title="Aucune session" message="Rien ne correspond à ces filtres." />
      ) : (
        <ul
          className="divide-y divide-white/[0.06] rounded-[10px] bg-white/[0.04] hairline"
          data-testid="sessions-list"
        >
          {items.map((s, i) => (
            <li key={s.id}>
              <button
                type="button"
                onClick={() => onOpen(s.id)}
                className={cn(
                  "flex w-full flex-wrap items-center gap-x-4 gap-y-1 px-3.5 py-2.5 text-left text-[12.5px] hover:bg-white/[0.05] focus-visible:bg-white/[0.07] focus-visible:outline-none",
                  i === 0 && "rounded-t-[10px]",
                )}
                data-testid="sessions-row"
              >
                <span className="w-[120px] text-white/65 tabular-nums">{dateTime.format(new Date(s.createdAt))}</span>
                <span className="font-mono text-[11.5px] text-white/85">{s.id.slice(0, 8)}</span>
                {s.label && <span className="font-semibold text-white/90">{s.label}</span>}
                <span className="font-mono text-[11.5px] text-white/70">{s.ip ?? "—"}</span>
                {s.location && <span className="text-white/60">{s.location.city ?? s.location.country ?? ""}</span>}
                <span className="text-white/70">
                  {LAYOUT_LABELS[s.layout]} · {BROWSER_LABELS[s.browser]}
                </span>
                <span className="text-white/60">{formatDuration(s.durationSec)}</span>
                <span className="text-white/60">
                  {s.counts.pages} pages · {s.counts.apps} apps · {s.counts.sites} sites · {s.counts.commands} commandes
                </span>
                {s.replay && (
                  <span className="ml-auto inline-flex items-center gap-1 text-accent-soft">
                    <Video size={13} aria-hidden="true" /> Replay
                  </span>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
      {data && data.totalPages > 1 && (
        <footer className="flex items-center justify-between text-[12px] text-white/60">
          <span>
            {data.total} session{data.total > 1 ? "s" : ""} · page {data.page} / {data.totalPages}
          </span>
          <span className="flex gap-2">
            <Button size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} data-testid="sessions-prev">
              Précédent
            </Button>
            <Button
              size="sm"
              disabled={page >= data.totalPages}
              onClick={() => setPage((p) => p + 1)}
              data-testid="sessions-next"
            >
              Suivant
            </Button>
          </span>
        </footer>
      )}
    </div>
  );
}

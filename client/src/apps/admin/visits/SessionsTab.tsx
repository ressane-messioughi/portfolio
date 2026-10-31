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
                  "grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1.5 px-3.5 py-2.5 text-left text-[12.5px] hover:bg-white/[0.05] focus-visible:bg-white/[0.07] focus-visible:outline-none @[760px]:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1.2fr)_90px]",
                  i === 0 && "rounded-t-[10px]",
                )}
                data-testid="sessions-row"
              >
                <span className="flex min-w-0 flex-col">
                  <span className="truncate font-medium text-white/90">
                    {s.label ??
                      (s.location ? [s.location.city, s.location.country].filter(Boolean).join(", ") : "Visiteur")}
                  </span>
                  <span className="truncate text-[11.5px] text-white/55 tabular-nums">
                    {dateTime.format(new Date(s.createdAt))} ·{" "}
                    <span className="font-mono">{s.ip ?? s.id.slice(0, 8)}</span>
                  </span>
                </span>
                <span className="col-start-2 row-start-1 inline-flex items-center justify-end gap-1 text-accent-soft @[760px]:col-start-4">
                  {s.replay ? (
                    <>
                      <Video size={13} aria-hidden="true" /> Replay
                    </>
                  ) : (
                    <span className="text-white/30">Sans replay</span>
                  )}
                </span>
                <span className="col-span-2 flex min-w-0 flex-col @[760px]:col-span-1 @[760px]:col-start-2 @[760px]:row-start-1">
                  <span className="truncate text-white/75">
                    {LAYOUT_LABELS[s.layout]} · {BROWSER_LABELS[s.browser]} · {formatDuration(s.durationSec)}
                  </span>
                </span>
                <span className="col-span-2 flex min-w-0 flex-wrap gap-1.5 text-[11px] @[760px]:col-span-1 @[760px]:col-start-3 @[760px]:row-start-1">
                  {(
                    [
                      [s.counts.pages, "pages"],
                      [s.counts.apps, "apps"],
                      [s.counts.sites, "sites"],
                      [s.counts.commands, "cmd"],
                    ] as const
                  ).map(([n, l]) => (
                    <span key={l} className="rounded-full bg-white/[0.07] px-2 py-0.5 text-white/70 tabular-nums">
                      {n} {l}
                    </span>
                  ))}
                </span>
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

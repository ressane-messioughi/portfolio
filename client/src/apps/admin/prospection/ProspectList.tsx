import { useState } from "react";
import { ArrowDownWideNarrow, ArrowUpNarrowWide, Search } from "lucide-react";
import { PROSPECTS_PATH } from "@/api/prospects";
import {
  PROSPECT_SOURCES,
  PROSPECT_STATUSES,
  type Paginated,
  type Prospect,
  type ProspectSort,
  type ProspectSource,
  type ProspectStatus,
} from "@/api/types";
import { Badge, Button, EmptyState, ErrorState, Input, LoadingState, Select, cn } from "@/components/ui";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { useFetch } from "@/hooks/useFetch";
import { AppScroll } from "../../shared/AppScroll";
import { formatCurrency, formatDay, todayIso } from "../../shared/format";
import { sortLabels, sourceLabels, statusLabels, statusTones } from "./labels";

const PAGE_SIZE = 50;

export function FollowUpDate({ day, status }: { day: string | null; status: ProspectStatus }) {
  if (!day) return <span className="text-white/30">—</span>;
  const today = todayIso();
  const closed = status === "won" || status === "lost";
  const overdue = !closed && day < today;
  const due = !closed && day === today;
  return (
    <span className={cn("tabular-nums", overdue ? "text-[#ff8a84]" : due ? "text-[#fcd34d]" : "text-white/70")}>
      {due ? "Aujourd'hui" : formatDay(day)}
      {overdue && " · en retard"}
    </span>
  );
}

export function ProspectList({ version, onOpen }: { version: number; onOpen: (prospect: Prospect) => void }) {
  const [statuses, setStatuses] = useState<ProspectStatus[]>([]);
  const [source, setSource] = useState<ProspectSource | "">("");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<ProspectSort>("updatedAt");
  const [order, setOrder] = useState<"asc" | "desc">("desc");
  const [page, setPage] = useState(1);
  const q = useDebouncedValue(search.trim(), 350);

  const { data, loading, error, refetch } = useFetch<Paginated<Prospect>>(PROSPECTS_PATH, {
    query: {
      page,
      limit: PAGE_SIZE,
      status: statuses.length ? statuses.join(",") : undefined,
      source: source || undefined,
      q: q || undefined,
      sort,
      order,
    },
    deps: [version],
  });

  const toggleStatus = (status: ProspectStatus) => {
    setStatuses((current) => (current.includes(status) ? current.filter((s) => s !== status) : [...current, status]));
    setPage(1);
  };

  return (
    <div className="flex h-full flex-col" data-testid="prospect-list">
      <div className="flex flex-wrap items-center gap-2 px-6 py-3">
        <div className="relative w-full max-w-56">
          <Search size={14} className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-white/60" />
          <Input
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Nom, société, e-mail, notes"
            aria-label="Rechercher un prospect"
            maxLength={100}
            className="h-8 pl-8"
            data-testid="prospect-search"
          />
        </div>
        <Select
          value={source}
          onChange={(e) => {
            setSource(e.target.value as ProspectSource | "");
            setPage(1);
          }}
          aria-label="Source"
          className="h-8 w-44"
        >
          <option value="">Toutes les sources</option>
          {PROSPECT_SOURCES.map((s) => (
            <option key={s} value={s}>
              {sourceLabels[s]}
            </option>
          ))}
        </Select>
        <Select
          value={sort}
          onChange={(e) => {
            const next = e.target.value as ProspectSort;
            setSort(next);
            setOrder(next === "name" || next === "nextFollowUp" ? "asc" : "desc");
          }}
          aria-label="Trier par"
          className="h-8 w-48"
        >
          {(Object.keys(sortLabels) as ProspectSort[]).map((key) => (
            <option key={key} value={key}>
              {sortLabels[key]}
            </option>
          ))}
        </Select>
        <Button
          size="sm"
          variant="ghost"
          className="h-8"
          aria-label={order === "asc" ? "Ordre croissant" : "Ordre décroissant"}
          onClick={() => setOrder(order === "asc" ? "desc" : "asc")}
        >
          {order === "asc" ? <ArrowUpNarrowWide size={15} /> : <ArrowDownWideNarrow size={15} />}
        </Button>
        <div className="flex w-full flex-wrap gap-1.5" role="group" aria-label="Filtrer par statut">
          {PROSPECT_STATUSES.map((status) => {
            const active = statuses.includes(status);
            return (
              <button
                key={status}
                type="button"
                aria-pressed={active}
                onClick={() => toggleStatus(status)}
                className={cn(
                  "rounded-full px-2.5 py-0.5 text-[12px] transition-colors",
                  active ? "bg-mac-accent text-white" : "bg-white/[0.07] text-white/65 hover:bg-white/[0.12]",
                )}
              >
                {statusLabels[status]}
              </button>
            );
          })}
        </div>
      </div>
      <div className="relative min-h-0 flex-1">
        {loading && !data ? (
          <LoadingState />
        ) : error && !data ? (
          <ErrorState error={error} onRetry={refetch} />
        ) : data && data.items.length === 0 ? (
          <EmptyState
            title="Aucun prospect"
            message="Ajustez les filtres ou ajoutez un nouveau prospect."
            illustration={null}
          />
        ) : data ? (
          <AppScroll className="px-6 pb-10">
            <table className="w-full border-separate border-spacing-y-1 text-left text-[13px]">
              <thead className="text-[11.5px] text-white/60">
                <tr>
                  <th className="px-3 py-1 font-medium">Contact</th>
                  <th className="px-3 py-1 font-medium">Statut</th>
                  <th className="hidden px-3 py-1 font-medium lg:table-cell">Source</th>
                  <th className="hidden px-3 py-1 text-right font-medium md:table-cell">Montant</th>
                  <th className="px-3 py-1 font-medium">Relance</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((prospect) => (
                  <tr
                    key={prospect.id}
                    tabIndex={0}
                    onClick={() => onOpen(prospect)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") onOpen(prospect);
                    }}
                    data-testid={`prospect-row-${prospect.id}`}
                    className="cursor-pointer bg-white/[0.04] outline-none hover:bg-white/[0.08] focus-visible:bg-white/[0.1] [&>td:first-child]:rounded-l-lg [&>td:last-child]:rounded-r-lg"
                  >
                    <td className="px-3 py-2">
                      <p className="font-medium text-white">{prospect.name}</p>
                      {prospect.company && <p className="text-[11.5px] text-white/60">{prospect.company}</p>}
                    </td>
                    <td className="px-3 py-2">
                      <Badge tone={statusTones[prospect.status]}>{statusLabels[prospect.status]}</Badge>
                    </td>
                    <td className="hidden px-3 py-2 text-white/60 lg:table-cell">{sourceLabels[prospect.source]}</td>
                    <td className="hidden px-3 py-2 text-right text-white/80 tabular-nums md:table-cell">
                      {prospect.estimatedValue !== null ? formatCurrency(prospect.estimatedValue) : "—"}
                    </td>
                    <td className="px-3 py-2">
                      <FollowUpDate day={prospect.nextFollowUp} status={prospect.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {data.totalPages > 1 && (
              <div className="mt-3 flex items-center justify-center gap-3">
                <Button size="sm" variant="ghost" disabled={page <= 1} onClick={() => setPage(page - 1)}>
                  Précédent
                </Button>
                <span className="text-[12px] text-white/60 tabular-nums">
                  {data.page} / {data.totalPages}
                </span>
                <Button size="sm" variant="ghost" disabled={page >= data.totalPages} onClick={() => setPage(page + 1)}>
                  Suivant
                </Button>
              </div>
            )}
          </AppScroll>
        ) : null}
      </div>
    </div>
  );
}

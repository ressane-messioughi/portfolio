import { useState } from "react";
import { Download, MapPin, Pencil, Trash2 } from "lucide-react";
import { VISITS_PATH, deleteVisits, downloadVisitsCsv, renameVisit } from "@/api/visits";
import type { Paginated, Visit } from "@/api/types";
import { Button, EmptyState, ErrorState, Input, LoadingState, Select, cn } from "@/components/ui";
import { useFetch } from "@/hooks/useFetch";
import { toApiError, type QueryParams } from "@/lib/api";
import { saveBlob } from "@/lib/saveBlob";
import { confirmDialog } from "@/store/confirm";
import { toast } from "@/store/toasts";
import { formatDuration } from "./VisitsChart";
import { BROWSER_LABELS, LAYOUT_LABELS } from "./VisitsStatsTab";

const LIMIT = 50;
const dateTime = new Intl.DateTimeFormat("fr-FR", { dateStyle: "short", timeStyle: "medium" });

const place = (v: Visit) => {
  const l = v.location;
  if (!l) return null;
  return [l.city, l.region, l.country].filter((x, i, a) => x && a.indexOf(x) === i).join(", ") || null;
};

/** Nom de la visite, modifiable sur place (Entrée valide, Échap annule, vide = effacer). */
function VisitLabel({ visit, onSaved }: { visit: Visit; onSaved: () => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const save = async () => {
    const next = draft?.trim() || null;
    setDraft(null);
    if (next === visit.label) return;
    try {
      await renameVisit(visit.id, next);
      onSaved();
    } catch (err) {
      toast.error("Renommage impossible", toApiError(err).message);
    }
  };
  if (draft !== null)
    return (
      <Input
        autoFocus
        value={draft}
        maxLength={80}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => void save()}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
          if (e.key === "Escape") setDraft(null);
        }}
        placeholder="Nom de la visite"
        className="h-6 w-[140px] text-[12px]"
        data-testid="visits-label-input"
      />
    );
  return (
    <button
      type="button"
      onClick={() => setDraft(visit.label ?? "")}
      className="group flex max-w-[160px] items-center gap-1 text-left"
      title="Renommer"
      data-testid="visits-label"
    >
      <span className={cn("truncate", visit.label ? "text-white/90" : "text-white/35")}>
        {visit.label ?? "Sans nom"}
      </span>
      <Pencil size={11} className="shrink-0 text-white/30 group-hover:text-accent-soft" />
    </button>
  );
}
type Filters = { from: string; to: string; path: string; layout: string; browser: string; referrer: string };
const EMPTY: Filters = { from: "", to: "", path: "", layout: "", browser: "", referrer: "" };

const toQuery = (f: Filters): QueryParams => ({
  from: f.from || undefined,
  to: f.to || undefined,
  path: f.path.trim() || undefined,
  layout: f.layout || undefined,
  browser: f.browser || undefined,
  referrer: f.referrer.trim() || undefined,
});

/** Admin > Visites > Historique : liste paginée filtrable, export CSV, suppression (période ou tout). */
export function VisitsHistoryTab({ onOpenSession }: { onOpenSession: (id: string) => void }) {
  const [filters, setFilters] = useState<Filters>(EMPTY);
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState<"export" | "delete" | null>(null);
  const { data, loading, error, refetch } = useFetch<Paginated<Visit>>(VISITS_PATH, {
    query: { ...toQuery(filters), page, limit: LIMIT },
  });
  const set = (patch: Partial<Filters>) => {
    setFilters((f) => ({ ...f, ...patch }));
    setPage(1);
  };
  const hasRange = Boolean(filters.from || filters.to);

  const exportCsv = async () => {
    setBusy("export");
    try {
      saveBlob(await downloadVisitsCsv(toQuery(filters)), "visites.csv");
    } catch (err) {
      toast.error("Export impossible", toApiError(err).message);
    } finally {
      setBusy(null);
    }
  };

  const remove = async () => {
    const ok = await confirmDialog({
      title: hasRange ? "Supprimer les visites de cette période ?" : "Supprimer toutes les visites ?",
      message: hasRange
        ? `Visites du ${filters.from || "début"} au ${filters.to || "aujourd'hui"} (dates incluses). Action définitive.`
        : "Toutes les visites seront supprimées (le compteur public est conservé). Action définitive.",
      confirmLabel: "Supprimer",
      danger: true,
    });
    if (!ok) return;
    setBusy("delete");
    try {
      const { deleted } = await deleteVisits(
        hasRange ? { from: filters.from || undefined, to: filters.to || undefined } : { all: "true" },
      );
      toast.success(`${deleted} visite${deleted > 1 ? "s" : ""} supprimée${deleted > 1 ? "s" : ""}`);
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
    <div className="space-y-3" data-testid="visits-history">
      <div className="flex flex-wrap items-end gap-3" role="search">
        <label className="flex flex-col gap-1 text-[12px] text-white/65">
          Du
          <Input
            type="date"
            value={filters.from}
            onChange={(e) => set({ from: e.target.value })}
            data-testid="visits-from"
          />
        </label>
        <label className="flex flex-col gap-1 text-[12px] text-white/65">
          Au
          <Input type="date" value={filters.to} onChange={(e) => set({ to: e.target.value })} data-testid="visits-to" />
        </label>
        <label className="flex w-[130px] flex-col gap-1 text-[12px] text-white/65">
          Page
          <Input
            value={filters.path}
            onChange={(e) => set({ path: e.target.value })}
            placeholder="#/projets"
            data-testid="visits-path"
          />
        </label>
        <label className="flex flex-col gap-1 text-[12px] text-white/65">
          Interface
          <Select value={filters.layout} onChange={(e) => set({ layout: e.target.value })} data-testid="visits-layout">
            <option value="">Toutes</option>
            {Object.entries(LAYOUT_LABELS).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </Select>
        </label>
        <label className="flex flex-col gap-1 text-[12px] text-white/65">
          Navigateur
          <Select
            value={filters.browser}
            onChange={(e) => set({ browser: e.target.value })}
            data-testid="visits-browser"
          >
            <option value="">Tous</option>
            {Object.entries(BROWSER_LABELS).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </Select>
        </label>
        <label className="flex w-[150px] flex-col gap-1 text-[12px] text-white/65">
          Origine
          <Input
            value={filters.referrer}
            onChange={(e) => set({ referrer: e.target.value })}
            placeholder="google.com ou direct"
            data-testid="visits-referrer"
          />
        </label>
        <span className="ml-auto flex gap-2">
          <Button
            size="sm"
            icon={<Download size={13} />}
            loading={busy === "export"}
            disabled={busy !== null}
            onClick={() => void exportCsv()}
            data-testid="visits-export"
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
            data-testid="visits-delete"
          >
            {hasRange ? "Supprimer la période" : "Tout supprimer"}
          </Button>
        </span>
      </div>
      {loading && !data ? (
        <LoadingState />
      ) : error && !data ? (
        <ErrorState error={error} onRetry={() => void refetch()} />
      ) : items.length === 0 ? (
        <EmptyState title="Aucune visite" message="Rien ne correspond à ces filtres." />
      ) : (
        <div className="overflow-x-auto">
          <table
            className="w-full min-w-[1080px] border-separate border-spacing-0 text-[12.5px]"
            data-testid="visits-table"
          >
            <thead className="text-left text-[11.5px] text-white/55">
              <tr>
                {[
                  "Nom",
                  "Date et heure",
                  "IP",
                  "Localisation",
                  "Page",
                  "Origine",
                  "Interface",
                  "Navigateur",
                  "Langue",
                  "Durée",
                  "Session",
                ].map((h) => (
                  <th key={h} scope="col" className="border-b border-white/10 py-1.5 pr-3 font-medium">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {items.map((v, i) => (
                <tr key={v.id} className={cn(i % 2 === 1 && "bg-white/[0.03]")} data-testid="visits-row">
                  <td className="py-1.5 pr-3">
                    <VisitLabel visit={v} onSaved={() => void refetch()} />
                  </td>
                  <td className="py-1.5 pr-3 whitespace-nowrap text-white/65 tabular-nums">
                    {dateTime.format(new Date(v.createdAt))}
                  </td>
                  <td className="py-1.5 pr-3 font-mono text-[11.5px] text-white/75">{v.ip ?? "—"}</td>
                  <td className="py-1.5 pr-3 text-white/75">
                    {place(v) ? (
                      v.location?.latitude != null && v.location.longitude != null ? (
                        <a
                          href={`https://www.openstreetmap.org/?mlat=${v.location.latitude}&mlon=${v.location.longitude}#map=11/${v.location.latitude}/${v.location.longitude}`}
                          target="_blank"
                          rel="noreferrer noopener"
                          className="inline-flex items-center gap-1 hover:text-accent-soft hover:underline"
                          title={`${v.location.latitude.toFixed(4)}, ${v.location.longitude.toFixed(4)}`}
                        >
                          <MapPin size={11} className="shrink-0" />
                          {place(v)}
                        </a>
                      ) : (
                        place(v)
                      )
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="py-1.5 pr-3 font-mono text-white/90">{v.path}</td>
                  <td className="py-1.5 pr-3 text-white/75">{v.referrerHost ?? "direct"}</td>
                  <td className="py-1.5 pr-3 text-white/75">{LAYOUT_LABELS[v.layout]}</td>
                  <td className="py-1.5 pr-3 text-white/75">{BROWSER_LABELS[v.browser]}</td>
                  <td className="py-1.5 pr-3 text-white/65">{v.lang ?? "—"}</td>
                  <td className="py-1.5 pr-3 text-white/65 tabular-nums">{formatDuration(v.durationSec)}</td>
                  <td className="py-1.5">
                    <button
                      type="button"
                      onClick={() => onOpenSession(v.id)}
                      className="font-mono text-[11px] text-accent-soft hover:underline"
                      title={v.id}
                    >
                      {v.id.slice(0, 8)}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {data && data.totalPages > 1 && (
        <footer className="flex items-center justify-between text-[12px] text-white/60">
          <span>
            {data.total} visite{data.total > 1 ? "s" : ""} · page {data.page} / {data.totalPages}
          </span>
          <span className="flex gap-2">
            <Button size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} data-testid="visits-prev">
              Précédent
            </Button>
            <Button
              size="sm"
              disabled={page >= data.totalPages}
              onClick={() => setPage((p) => p + 1)}
              data-testid="visits-next"
            >
              Suivant
            </Button>
          </span>
        </footer>
      )}
    </div>
  );
}

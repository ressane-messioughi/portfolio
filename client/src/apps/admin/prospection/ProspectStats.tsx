import { PROSPECT_STATS_PATH } from "@/api/prospects";
import { PROSPECT_STATUSES, type ProspectStats as Stats } from "@/api/types";
import { Spinner, cn } from "@/components/ui";
import { useFetch } from "@/hooks/useFetch";
import { formatCurrency } from "../../shared/format";
import { statusColors, statusLabels } from "./labels";

function Tile({ label, value, tone }: { label: string; value: string | number; tone?: "danger" | "warning" }) {
  return (
    <div className="rounded-xl bg-white/[0.045] px-4 py-3 hairline">
      <p className="text-[11.5px] text-white/60">{label}</p>
      <p
        className={cn(
          "mt-0.5 text-[20px] font-semibold tracking-tight tabular-nums",
          tone === "danger" ? "text-[#ff8a84]" : tone === "warning" ? "text-[#fcd34d]" : "text-white",
        )}
      >
        {value}
      </p>
    </div>
  );
}

export function ProspectStats({ version }: { version: number }) {
  const { data, error } = useFetch<Stats>(PROSPECT_STATS_PATH, { deps: [version] });
  if (error && !data)
    return <p className="px-6 text-[12.5px] text-[#ff8a84]">Statistiques indisponibles : {error.message}</p>;
  if (!data) {
    return (
      <div className="flex h-[84px] items-center px-6 text-white/60">
        <Spinner />
      </div>
    );
  }
  return (
    <div className="px-6" data-testid="prospect-stats">
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        <Tile label="Prospects" value={data.total} />
        <Tile label="Pipeline (hors gagnés/perdus)" value={formatCurrency(data.pipelineValue)} />
        <Tile label="Relances à faire" value={data.due} tone={data.due > 0 ? "warning" : undefined} />
        <Tile label="Relances en retard" value={data.overdue} tone={data.overdue > 0 ? "danger" : undefined} />
      </div>
      {data.total > 0 && (
        <div className="mt-3">
          <div
            className="flex h-2 overflow-hidden rounded-full bg-white/10"
            role="img"
            aria-label="Répartition par statut"
          >
            {PROSPECT_STATUSES.map((status) =>
              data.byStatus[status] > 0 ? (
                <div
                  key={status}
                  style={{ width: `${(data.byStatus[status] / data.total) * 100}%`, background: statusColors[status] }}
                />
              ) : null,
            )}
          </div>
          <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
            {PROSPECT_STATUSES.map((status) => (
              <li key={status} className="flex items-center gap-1.5 text-[11.5px] text-white/60">
                <span className="h-2 w-2 rounded-full" style={{ background: statusColors[status] }} />
                {statusLabels[status]} <span className="text-white/90 tabular-nums">{data.byStatus[status]}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

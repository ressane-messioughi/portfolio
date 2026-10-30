import { useState } from "react";
import { VISITS_STATS_PATH } from "@/api/visits";
import type { VisitBrowser, VisitLayout, VisitStats } from "@/api/types";
import { ErrorState, Input, LoadingState, SegmentedControl, Switch } from "@/components/ui";
import { useFetch } from "@/hooks/useFetch";
import { SettingsGroup, SettingsRow } from "../../shared/SettingsGroup";
import { useSettingsSave } from "../useSettingsSave";
import { VisitsChart, formatDuration } from "./VisitsChart";

export const LAYOUT_LABELS: Record<VisitLayout, string> = { desktop: "Ordinateur", ipad: "iPad", iphone: "iPhone" };
export const BROWSER_LABELS: Record<VisitBrowser, string> = {
  chrome: "Chrome",
  safari: "Safari",
  firefox: "Firefox",
  edge: "Edge",
  opera: "Opera",
  samsung: "Samsung Internet",
  other: "Autre",
};

function Card({ label, value, testId }: { label: string; value: string; testId: string }) {
  return (
    <div className="rounded-[12px] bg-white/[0.05] px-4 py-3 hairline" data-testid={testId}>
      <p className="text-[11.5px] text-white/60">{label}</p>
      <p className="mt-0.5 text-[24px] font-semibold tracking-tight text-white tabular-nums">{value}</p>
    </div>
  );
}

/** Liste « barres horizontales » : libellé, barre (une seule teinte, l'accent), valeur en texte. */
function Breakdown({
  title,
  rows,
  testId,
}: {
  title: string;
  rows: { label: string; value: number }[];
  testId: string;
}) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <section className="rounded-[12px] bg-white/[0.05] p-3.5 hairline" data-testid={testId}>
      <h3 className="mb-2 text-[12.5px] font-semibold text-white/85">{title}</h3>
      {rows.length === 0 ? (
        <p className="text-[12px] text-white/55">Aucune donnée.</p>
      ) : (
        <ul className="space-y-1.5">
          {rows.map((row) => (
            <li key={row.label} className="text-[12px]">
              <div className="flex justify-between gap-3 text-white/80">
                <span className="truncate" title={row.label}>
                  {row.label}
                </span>
                <span className="tabular-nums text-white/65">{row.value}</span>
              </div>
              <div className="mt-0.5 h-[4px] rounded-full bg-white/[0.06]" aria-hidden="true">
                <div
                  className="h-full rounded-full bg-[var(--accent)]"
                  style={{ width: `${(row.value / max) * 100}%` }}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

const fromRecord = <K extends string>(record: Record<K, number>, labels: Record<K, string>) =>
  (Object.entries(record) as [K, number][])
    .filter(([, v]) => v > 0)
    .sort((a, b) => b[1] - a[1])
    .map(([k, v]) => ({ label: labels[k] ?? k, value: v }));

/** Admin > Visites > Statistiques (API §6 undecies) : totaux, courbe jour/semaine, tops, répartitions, réglages. */
export function VisitsStatsTab() {
  const [range, setRange] = useState({ from: "", to: "" });
  const [granularity, setGranularity] = useState<"day" | "week">("day");
  const { data, loading, error, refetch } = useFetch<VisitStats>(VISITS_STATS_PATH, {
    query: { from: range.from || undefined, to: range.to || undefined, granularity },
  });
  const { settings, save, saving } = useSettingsSave();

  return (
    <div className="space-y-4" data-testid="visits-stats">
      <div className="flex flex-wrap items-end gap-3" role="search">
        <label className="flex flex-col gap-1 text-[12px] text-white/65">
          Du
          <Input
            type="date"
            value={range.from}
            onChange={(e) => setRange((r) => ({ ...r, from: e.target.value }))}
            data-testid="visits-stats-from"
          />
        </label>
        <label className="flex flex-col gap-1 text-[12px] text-white/65">
          Au
          <Input
            type="date"
            value={range.to}
            onChange={(e) => setRange((r) => ({ ...r, to: e.target.value }))}
            data-testid="visits-stats-to"
          />
        </label>
        <SegmentedControl
          label="Granularité"
          value={granularity}
          onChange={setGranularity}
          options={[
            { value: "day", label: "Jour", testId: "visits-granularity-day" },
            { value: "week", label: "Semaine", testId: "visits-granularity-week" },
          ]}
        />
      </div>
      {loading && !data ? (
        <LoadingState />
      ) : error && !data ? (
        <ErrorState error={error} onRetry={() => void refetch()} />
      ) : data ? (
        <>
          <div className="grid grid-cols-2 gap-3 @[640px]:grid-cols-3">
            <Card label="Visiteurs uniques" value={String(data.totals.visitors)} testId="visits-total-visitors" />
            <Card label="Visites" value={String(data.totals.visits)} testId="visits-total-visits" />
            <Card
              label="Durée moyenne"
              value={formatDuration(data.totals.avgDurationSec)}
              testId="visits-total-duration"
            />
          </div>
          <div className="rounded-[12px] bg-white/[0.05] p-3.5 hairline">
            <VisitsChart stats={data} />
          </div>
          <div className="grid gap-3 @[640px]:grid-cols-2">
            <Breakdown
              title="Pages d'entrée"
              testId="visits-top-pages"
              rows={data.topPages.map((p) => ({ label: p.path === "/" ? "/ (bureau)" : p.path, value: p.visits }))}
            />
            <Breakdown
              title="Sites d'origine"
              testId="visits-top-referrers"
              rows={data.topReferrers.map((r) => ({ label: r.host ?? "Accès direct", value: r.visits }))}
            />
            <Breakdown title="Interfaces" testId="visits-layouts" rows={fromRecord(data.layouts, LAYOUT_LABELS)} />
            <Breakdown title="Navigateurs" testId="visits-browsers" rows={fromRecord(data.browsers, BROWSER_LABELS)} />
          </div>
        </>
      ) : null}

      <SettingsGroup
        title="Mesure d'audience"
        testId="visits-settings"
        footer="Sans cookie ; robots et administrateur exclus. Réduire la durée supprime aussitôt les visites plus anciennes."
      >
        <SettingsRow
          label="Mesure activée"
          description="Désactivée : rien n'est enregistré (ni parcours ni replay), widget masqué."
        >
          <Switch
            label="Activer la mesure d'audience"
            checked={settings.analytics.enabled}
            disabled={saving}
            onChange={(enabled) =>
              void save({ analytics: { enabled } }, enabled ? "Mesure activée" : "Mesure désactivée")
            }
            data-testid="visits-enabled"
          />
        </SettingsRow>
        <SettingsRow label="Conservation des visites" description="1 à 13 mois.">
          <select
            value={settings.analytics.retentionMonths}
            disabled={saving}
            onChange={(e) =>
              void save({ analytics: { retentionMonths: Number(e.target.value) } }, "Conservation modifiée")
            }
            className="h-[26px] rounded-[6px] bg-white/[0.08] px-2 text-[12.5px] text-white hairline"
            aria-label="Conservation des visites en mois"
            data-testid="visits-retention"
          >
            {Array.from({ length: 13 }, (_, i) => i + 1).map((m) => (
              <option key={m} value={m}>
                {m} mois
              </option>
            ))}
          </select>
        </SettingsRow>
        <SettingsRow label="Widget Visiteurs" description="Bureau, écran d'accueil iOS et « aujourd'hui » : Apparence.">
          <Switch
            label="Afficher le widget Visiteurs sur le bureau"
            checked={settings.visitorWidget.enabled}
            disabled={saving}
            onChange={(enabled) =>
              void save({ visitorWidget: { enabled } }, enabled ? "Widget affiché" : "Widget masqué")
            }
            data-testid="visits-widget-enabled"
          />
        </SettingsRow>
      </SettingsGroup>
    </div>
  );
}

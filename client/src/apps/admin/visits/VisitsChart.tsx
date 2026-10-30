import { useId, useState, type PointerEvent } from "react";
import type { VisitStats } from "@/api/types";

type Point = VisitStats["series"][number];

const W = 640;
const H = 200;
const PAD = { top: 12, right: 12, bottom: 24, left: 34 };
const day = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", timeZone: "UTC" });

export const periodLabel = (period: string, granularity: VisitStats["granularity"]) =>
  `${granularity === "week" ? "Semaine du " : ""}${day.format(new Date(`${period}T00:00:00Z`))}`;

/** Graduation « ronde » de l'axe vertical (1, 2, 5 × 10ⁿ). */
function niceMax(value: number): number {
  if (value <= 4) return 4;
  const pow = 10 ** Math.floor(Math.log10(value));
  const step = [1, 2, 5, 10].find((m) => m * pow >= value / 4) ?? 10;
  return step * pow * 4;
}

/**
 * Courbe des visites et visiteurs (SVG léger, sans bibliothèque) : un seul axe, deux séries de même unité, légende,
 * réticule + infobulle au survol, tableau de données équivalent (lecteurs d'écran, `<details>`).
 */
export function VisitsChart({ stats }: { stats: VisitStats }) {
  const titleId = useId();
  const [hover, setHover] = useState<number | null>(null);
  const series = stats.series;
  const max = niceMax(Math.max(1, ...series.map((p) => Math.max(p.visits, p.visitors ?? 0))));
  const innerW = W - PAD.left - PAD.right;
  const innerH = H - PAD.top - PAD.bottom;
  const x = (i: number) => PAD.left + (series.length <= 1 ? innerW / 2 : (i / (series.length - 1)) * innerW);
  const y = (v: number) => PAD.top + innerH - (v / max) * innerH;
  const line = (pick: (p: Point) => number | null) =>
    series
      .map((p, i) => ({ v: pick(p), i }))
      .filter((d): d is { v: number; i: number } => d.v !== null)
      .map((d, k) => `${k === 0 ? "M" : "L"}${x(d.i).toFixed(1)},${y(d.v).toFixed(1)}`)
      .join(" ");
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => Math.round(max * f));
  const labelEvery = Math.max(1, Math.ceil(series.length / 7));

  const onMove = (event: PointerEvent<SVGSVGElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const px = ((event.clientX - rect.left) / rect.width) * W;
    const ratio = (px - PAD.left) / innerW;
    setHover(Math.min(series.length - 1, Math.max(0, Math.round(ratio * (series.length - 1)))));
  };
  const point = hover !== null ? series[hover] : null;

  return (
    <figure className="m-0" data-testid="visits-chart">
      <figcaption id={titleId} className="mb-2 flex flex-wrap items-center gap-4 text-[12px] text-white/70">
        <span className="font-semibold text-white/90">Fréquentation</span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-[2px] w-4 rounded-full bg-[var(--accent)]" aria-hidden="true" /> Visiteurs uniques
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-0 w-4 border-t-2 border-dashed border-white/55" aria-hidden="true" /> Visites
        </span>
      </figcaption>
      <div className="relative">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="block h-auto w-full touch-none"
          role="img"
          aria-labelledby={titleId}
          onPointerMove={onMove}
          onPointerLeave={() => setHover(null)}
        >
          {ticks.map((t) => (
            <g key={t}>
              <line x1={PAD.left} x2={W - PAD.right} y1={y(t)} y2={y(t)} stroke="currentColor" strokeOpacity={0.08} />
              <text x={PAD.left - 6} y={y(t) + 3.5} textAnchor="end" fontSize={10} fill="currentColor" opacity={0.5}>
                {t}
              </text>
            </g>
          ))}
          {series.map((p, i) =>
            i % labelEvery === 0 ? (
              <text
                key={p.period}
                x={x(i)}
                y={H - 6}
                textAnchor="middle"
                fontSize={10}
                fill="currentColor"
                opacity={0.5}
              >
                {day.format(new Date(`${p.period}T00:00:00Z`))}
              </text>
            ) : null,
          )}
          <path
            d={line((p) => p.visits)}
            fill="none"
            stroke="currentColor"
            strokeOpacity={0.55}
            strokeWidth={2}
            strokeDasharray="4 3"
            strokeLinejoin="round"
          />
          <path
            d={line((p) => p.visitors)}
            fill="none"
            stroke="var(--accent)"
            strokeWidth={2}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
          {point && hover !== null && (
            <g pointerEvents="none">
              <line
                x1={x(hover)}
                x2={x(hover)}
                y1={PAD.top}
                y2={PAD.top + innerH}
                stroke="currentColor"
                strokeOpacity={0.25}
              />
              {point.visitors !== null && (
                <circle
                  cx={x(hover)}
                  cy={y(point.visitors)}
                  r={4}
                  fill="var(--accent)"
                  stroke="var(--color-mac-window, #1e1e1e)"
                  strokeWidth={2}
                />
              )}
              <circle
                cx={x(hover)}
                cy={y(point.visits)}
                r={4}
                fill="currentColor"
                fillOpacity={0.7}
                stroke="var(--color-mac-window, #1e1e1e)"
                strokeWidth={2}
              />
            </g>
          )}
        </svg>
        {point && hover !== null && (
          <div
            className="pointer-events-none absolute top-1 rounded-[8px] bg-black/75 px-2.5 py-1.5 text-[11.5px] leading-snug text-white shadow-menu"
            style={{
              left: `${(x(hover) / W) * 100}%`,
              transform: `translateX(${hover > series.length / 2 ? "-105%" : "5%"})`,
            }}
            data-testid="visits-chart-tooltip"
          >
            <p className="font-semibold">{periodLabel(point.period, stats.granularity)}</p>
            <p>Visiteurs : {point.visitors ?? "—"}</p>
            <p>Visites : {point.visits}</p>
          </div>
        )}
      </div>
      <details className="mt-2 text-[12px] text-white/70">
        <summary className="cursor-pointer select-none">Afficher les données</summary>
        <table className="mt-2 w-full text-left tabular-nums" data-testid="visits-chart-table">
          <caption className="sr-only">Visiteurs et visites par période</caption>
          <thead className="text-white/55">
            <tr>
              <th scope="col" className="py-1 font-medium">
                Période
              </th>
              <th scope="col" className="py-1 font-medium">
                Visiteurs
              </th>
              <th scope="col" className="py-1 font-medium">
                Visites
              </th>
              <th scope="col" className="py-1 font-medium">
                Durée moyenne
              </th>
            </tr>
          </thead>
          <tbody>
            {series.map((p) => (
              <tr key={p.period} className="border-t border-white/[0.06]">
                <th scope="row" className="py-1 font-normal">
                  {periodLabel(p.period, stats.granularity)}
                </th>
                <td className="py-1">{p.visitors ?? "—"}</td>
                <td className="py-1">{p.visits}</td>
                <td className="py-1">{formatDuration(p.avgDurationSec)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}

export function formatDuration(sec: number | null): string {
  if (sec === null) return "—";
  const s = Math.round(sec);
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  return m < 60
    ? `${m} min ${String(s % 60).padStart(2, "0")}`
    : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}`;
}

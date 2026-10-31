import { useEffect, useRef, useState } from "react";
import { Globe, MapPin, X } from "lucide-react";
import type { SessionSummary } from "@/api/types";
import { formatDuration } from "./VisitsChart";
import { BROWSER_LABELS, LAYOUT_LABELS } from "./VisitsStatsTab";

const fullDate = new Intl.DateTimeFormat("fr-FR", { dateStyle: "full", timeStyle: "medium" });

/** v1.13 : IP cliquable du replay → fiche de tout ce que l'on sait du visiteur de cette session. */
export function VisitorCard({ session }: { session: SessionSummary }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const l = session.location;
  const place = l ? [l.city, l.region, l.country].filter((x, i, a) => x && a.indexOf(x) === i).join(", ") : "";
  const hasCoords = l?.latitude != null && l.longitude != null;
  const rows: Array<[string, React.ReactNode]> = [
    ["Nom", session.label ?? "Sans nom"],
    ["Adresse IP", <span className="font-mono select-all">{session.ip ?? "inconnue"}</span>],
    ["Date et heure", fullDate.format(new Date(session.createdAt))],
    ["Localisation", place || "—"],
    [
      "Coordonnées",
      hasCoords ? (
        <a
          href={`https://www.openstreetmap.org/?mlat=${l!.latitude}&mlon=${l!.longitude}#map=11/${l!.latitude}/${l!.longitude}`}
          target="_blank"
          rel="noreferrer noopener"
          className="text-accent-soft hover:underline"
        >
          {l!.latitude!.toFixed(4)}, {l!.longitude!.toFixed(4)}
        </a>
      ) : (
        "—"
      ),
    ],
    ["Interface", LAYOUT_LABELS[session.layout as keyof typeof LAYOUT_LABELS] ?? session.layout],
    ["Navigateur", BROWSER_LABELS[session.browser as keyof typeof BROWSER_LABELS] ?? session.browser],
    ["Langue", session.lang ?? "—"],
    ["Origine", session.referrerHost ?? "accès direct"],
    ["Page d'entrée", <span className="font-mono">{session.path}</span>],
    ["Durée", formatDuration(session.durationSec)],
    ["Visiteur du jour", <span className="font-mono">{session.visitor ?? "—"}</span>],
    [
      "Activité",
      `${session.counts.pages} pages · ${session.counts.apps} apps · ${session.counts.sites} sites · ${session.counts.commands} commandes`,
    ],
  ];

  return (
    <span ref={root} className="relative inline-block">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="dialog"
        className="inline-flex items-center gap-1 rounded-[6px] bg-white/[0.06] px-2 py-0.5 font-mono text-[11.5px] text-white/85 hairline hover:bg-white/[0.1] hover:text-accent-soft"
        data-testid="visitor-ip"
      >
        <Globe size={11} aria-hidden="true" />
        {session.ip ?? "IP inconnue"}
      </button>
      {open && (
        <div
          role="dialog"
          aria-label="Fiche du visiteur"
          className="absolute top-full left-0 z-30 mt-1.5 w-[340px] max-w-[calc(100vw-32px)] rounded-[12px] bg-[#2a2a2c]/95 p-3.5 text-[12px] shadow-2xl ring-1 ring-white/10 backdrop-blur-xl"
          data-testid="visitor-card"
        >
          <header className="mb-2 flex items-center gap-2">
            <MapPin size={14} className="text-accent-soft" aria-hidden="true" />
            <span className="flex-1 truncate text-[13px] font-semibold text-white">
              {session.label ?? place ?? "Visiteur"}
            </span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Fermer"
              className="rounded-full p-0.5 text-white/50 hover:bg-white/10 hover:text-white"
            >
              <X size={13} />
            </button>
          </header>
          <dl className="grid grid-cols-[110px_1fr] gap-x-3 gap-y-1.5">
            {rows.map(([k, v]) => (
              <div key={k} className="contents">
                <dt className="text-white/50">{k}</dt>
                <dd className="min-w-0 break-words text-white/90">{v}</dd>
              </div>
            ))}
          </dl>
          {l && <p className="mt-2.5 text-[10.5px] text-white/35">Localisation approximative · DB-IP (CC BY 4.0)</p>}
        </div>
      )}
    </span>
  );
}

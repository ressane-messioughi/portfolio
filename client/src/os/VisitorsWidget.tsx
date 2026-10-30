import { Users } from "lucide-react";
import { VISITS_SUMMARY_PATH, type VisitSummary } from "@/api/visits";
import { useFetch } from "@/hooks/useFetch";
import { useIdleAfterMount } from "@/hooks/useShellRendered";
import { useSettingsStore } from "@/store/settings";

const number = new Intl.NumberFormat("fr-FR");

/** Widget « Visiteurs » (F53) : total en grand, « aujourd'hui » dessous ; une requête au montage, sans polling. */
export function VisitorsWidget({ className = "" }: { className?: string }) {
  const showToday = useSettingsStore((s) => s.settings.visitorWidget.showToday);
  const idle = useIdleAfterMount();
  const { data } = useFetch<VisitSummary>(idle ? VISITS_SUMMARY_PATH : null);
  if (!data) return null;
  const label = `Visiteurs : ${number.format(data.total)} au total${showToday ? `, ${number.format(data.today)} aujourd'hui` : ""}`;
  return (
    <div
      role="img"
      aria-label={label}
      data-testid="widget-visitors"
      className={`glass flex h-[100px] w-[170px] flex-col rounded-[22px] p-3.5 text-white shadow-[0_0_0_0.5px_rgb(0_0_0/0.3),inset_0_0_0_0.5px_rgb(255_255_255/0.16)] select-none ${className}`}
    >
      <span className="flex items-center gap-1.5 text-[11.5px] font-semibold tracking-wide text-accent-soft uppercase">
        <Users size={13} aria-hidden="true" /> Visiteurs
      </span>
      <span className="mt-1 text-[30px] leading-none font-semibold tabular-nums">{number.format(data.total)}</span>
      {showToday && (
        <span className="mt-auto text-[11.5px] text-white/70 tabular-nums">
          {number.format(data.today)} aujourd'hui
        </span>
      )}
    </div>
  );
}

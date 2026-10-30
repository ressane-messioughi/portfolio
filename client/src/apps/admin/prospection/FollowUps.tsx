import { useState } from "react";
import { CalendarClock, Check, Mail, Phone } from "lucide-react";
import { PROSPECTS_PATH, updateProspect } from "@/api/prospects";
import type { Paginated, Prospect } from "@/api/types";
import { Badge, Button, EmptyState, ErrorState, LoadingState } from "@/components/ui";
import { useFetch } from "@/hooks/useFetch";
import { toApiError } from "@/lib/api";
import { toast } from "@/store/toasts";
import { AppScroll } from "../../shared/AppScroll";
import { todayIso } from "../../shared/format";
import { FollowUpDate } from "./ProspectList";
import { statusLabels, statusTones } from "./labels";

/** Relances dues (date ≤ aujourd'hui, hors gagnés/perdus). */
export function FollowUps({
  version,
  onChanged,
  onOpen,
}: {
  version: number;
  onChanged: () => void;
  onOpen: (p: Prospect) => void;
}) {
  const { data, loading, error, refetch } = useFetch<Paginated<Prospect>>(PROSPECTS_PATH, {
    query: { due: true, sort: "nextFollowUp", order: "asc", limit: 200 },
    deps: [version],
  });
  const [busyId, setBusyId] = useState<number | null>(null);

  const act = async (prospect: Prospect, patch: Parameters<typeof updateProspect>[1], message: string) => {
    setBusyId(prospect.id);
    try {
      await updateProspect(prospect.id, patch);
      toast.success(message, prospect.name);
      onChanged();
    } catch (err) {
      toast.error("Action impossible", toApiError(err).message);
    } finally {
      setBusyId(null);
    }
  };

  if (loading && !data) return <LoadingState />;
  if (error && !data) return <ErrorState error={error} onRetry={refetch} />;
  if (!data || data.items.length === 0) {
    return <EmptyState title="Aucune relance à faire" message="Vous êtes à jour. Profitez-en !" illustration={null} />;
  }

  return (
    <AppScroll className="px-6 pt-3 pb-10">
      <ul className="grid gap-2" data-testid="followup-list">
        {data.items.map((prospect) => (
          <li
            key={prospect.id}
            className="flex flex-wrap items-center gap-3 rounded-xl bg-white/[0.04] px-4 py-3 hairline"
            data-testid={`followup-${prospect.id}`}
          >
            <CalendarClock size={18} className="shrink-0 text-white/60" />
            <button type="button" onClick={() => onOpen(prospect)} className="min-w-0 flex-1 text-left">
              <p className="flex items-center gap-2 text-[13.5px] font-medium text-white">
                {prospect.name}
                <Badge tone={statusTones[prospect.status]}>{statusLabels[prospect.status]}</Badge>
              </p>
              <p className="text-[12px] text-white/60">
                {prospect.company ? `${prospect.company} · ` : ""}
                <FollowUpDate day={prospect.nextFollowUp} status={prospect.status} />
              </p>
            </button>
            <div className="flex items-center gap-1">
              {prospect.phone && (
                <a
                  href={`tel:${prospect.phone}`}
                  aria-label={`Appeler ${prospect.name}`}
                  className="rounded-md p-1.5 text-white/60 hover:bg-white/10 hover:text-white"
                >
                  <Phone size={14} />
                </a>
              )}
              {prospect.email && (
                <a
                  href={`mailto:${prospect.email}`}
                  aria-label={`Écrire à ${prospect.name}`}
                  className="rounded-md p-1.5 text-white/60 hover:bg-white/10 hover:text-white"
                >
                  <Mail size={14} />
                </a>
              )}
              <Button
                size="sm"
                variant="ghost"
                disabled={busyId === prospect.id}
                onClick={() => act(prospect, { nextFollowUp: todayIso(7) }, "Relance reportée d'une semaine")}
              >
                +7 j
              </Button>
              <Button
                size="sm"
                icon={<Check size={13} />}
                loading={busyId === prospect.id}
                onClick={() =>
                  act(
                    prospect,
                    {
                      lastContactedAt: todayIso(),
                      nextFollowUp: null,
                      ...(prospect.status === "new" ? { status: "contacted" as const } : {}),
                    },
                    "Relance effectuée",
                  )
                }
                data-testid={`followup-done-${prospect.id}`}
              >
                Fait
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </AppScroll>
  );
}

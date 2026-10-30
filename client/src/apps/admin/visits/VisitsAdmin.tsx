import { RotateCcw } from "lucide-react";
import { resetVisitTotal } from "@/api/v112";
import { Button, SegmentedControl } from "@/components/ui";
import { toApiError } from "@/lib/api";
import { confirmDialog } from "@/store/confirm";
import { toast } from "@/store/toasts";
import { SectionHeader } from "../SectionHeader";
import { SessionDetail } from "./SessionDetail";
import { SessionsTab } from "./SessionsTab";
import { VisitsHistoryTab } from "./VisitsHistoryTab";
import { VisitsStatsTab } from "./VisitsStatsTab";

type Tab = "stats" | "historique" | "parcours";
const isTab = (value: string | undefined): value is Tab =>
  value === "stats" || value === "historique" || value === "parcours";

/** Remise à zéro du total public (v1.12) : statistiques, sessions et replays conservés. */
async function resetCounter(): Promise<void> {
  const ok = await confirmDialog({
    title: "Réinitialiser le compteur de visiteurs ?",
    message: "Le total public repartira de 0. Les statistiques et les sessions sont conservées.",
    confirmLabel: "Réinitialiser",
    danger: true,
  });
  if (!ok) return;
  try {
    await resetVisitTotal();
    toast.success("Compteur réinitialisé");
  } catch (err) {
    toast.error("Réinitialisation impossible", toApiError(err).message);
  }
}

/** Admin > Visites (API v1.10 §6 undecies et duodecies) : statistiques, historique, parcours et replays. */
export function VisitsAdmin({ route, navigate }: { route: string[]; navigate: (next: string[]) => void }) {
  const tab: Tab = isTab(route[0]) ? route[0] : "stats";
  const sessionId = tab === "parcours" ? route[1] : undefined;
  const openSession = (id: string) => navigate(["parcours", id]);

  return (
    <div className="flex h-full flex-col" data-testid="admin-section-visites">
      <SectionHeader
        title="Visites"
        subtitle="Mesure d'audience sans cookie : IP, localisation, heure, parcours et replays."
        actions={
          <>
            <Button
              size="sm"
              variant="ghost"
              icon={<RotateCcw size={12} />}
              onClick={() => void resetCounter()}
              data-testid="visits-reset-total"
            >
              Réinitialiser le compteur
            </Button>
            <SegmentedControl
              label="Vue"
              value={tab}
              onChange={(next) => navigate(next === "stats" ? [] : [next])}
              options={[
                { value: "stats", label: "Statistiques", testId: "visits-tab-stats" },
                { value: "historique", label: "Historique", testId: "visits-tab-history" },
                { value: "parcours", label: "Parcours", testId: "visits-tab-sessions" },
              ]}
            />
          </>
        }
      />
      <div className="@container min-h-0 flex-1 overflow-y-auto px-6 pb-6">
        {tab === "stats" && <VisitsStatsTab />}
        {tab === "historique" && <VisitsHistoryTab onOpenSession={openSession} />}
        {tab === "parcours" &&
          (sessionId ? (
            <SessionDetail key={sessionId} id={sessionId} onBack={() => navigate(["parcours"])} />
          ) : (
            <SessionsTab onOpen={openSession} />
          ))}
      </div>
    </div>
  );
}

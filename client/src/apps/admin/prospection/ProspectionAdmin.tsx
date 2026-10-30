import { useState } from "react";
import { Plus } from "lucide-react";
import { PROSPECTS_PATH } from "@/api/prospects";
import type { Prospect } from "@/api/types";
import { Button, EmptyState, ErrorState, LoadingState, SegmentedControl } from "@/components/ui";
import { useFetch } from "@/hooks/useFetch";
import { SectionHeader } from "../SectionHeader";
import type { AdminSectionProps } from "../types";
import { FollowUps } from "./FollowUps";
import { ProspectForm } from "./ProspectForm";
import { ProspectList } from "./ProspectList";
import { ProspectStats } from "./ProspectStats";

type Tab = "pipeline" | "relances";

function EditProspect({ id, onDone, onCancel }: { id: string; onDone: () => void; onCancel: () => void }) {
  const { data, loading, error, refetch } = useFetch<Prospect>(`${PROSPECTS_PATH}/${encodeURIComponent(id)}`);
  if (loading && !data) return <LoadingState />;
  if (error?.code === "NOT_FOUND") {
    return (
      <EmptyState
        title="Prospect introuvable"
        illustration={null}
        action={<Button onClick={onCancel}>Retour</Button>}
      />
    );
  }
  if (error || !data) return <ErrorState error={error} onRetry={refetch} />;
  return <ProspectForm key={data.id} prospect={data} onDone={onDone} onCancel={onCancel} />;
}

export function ProspectionAdmin({ route, navigate }: AdminSectionProps) {
  // Incrémenté après chaque modification : recharge listes et statistiques.
  const [version, setVersion] = useState(0);
  const bump = () => setVersion((v) => v + 1);
  const tab: Tab = route[0] === "relances" ? "relances" : "pipeline";
  const back = () => navigate(tab === "relances" ? ["relances"] : []);
  const done = () => {
    bump();
    back();
  };

  if (route[0] === "new") return <ProspectForm onDone={done} onCancel={back} />;
  if (route[0] === "edit" && route[1]) return <EditProspect id={route[1]} onDone={done} onCancel={back} />;

  const open = (prospect: Prospect) => navigate(["edit", String(prospect.id)]);

  return (
    <div className="flex h-full flex-col" data-testid="admin-prospection">
      <SectionHeader
        title="Prospection"
        actions={
          <>
            <SegmentedControl<Tab>
              label="Vue"
              value={tab}
              onChange={(value) => navigate(value === "relances" ? ["relances"] : [])}
              options={[
                { value: "pipeline", label: "Pipeline" },
                { value: "relances", label: "Relances" },
              ]}
            />
            <Button
              variant="primary"
              icon={<Plus size={14} />}
              onClick={() => navigate(["new"])}
              data-testid="prospect-new"
            >
              Nouveau prospect
            </Button>
          </>
        }
      />
      <ProspectStats version={version} />
      <div className="relative mt-2 min-h-0 flex-1">
        {tab === "relances" ? (
          <FollowUps version={version} onChanged={bump} onOpen={open} />
        ) : (
          <ProspectList version={version} onOpen={open} />
        )}
      </div>
    </div>
  );
}

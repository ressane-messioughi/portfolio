import { useState } from "react";
import { Plus } from "lucide-react";
import { PROJECTS_PATH, deleteProject, reorderProjects, toProjectInput, updateProject } from "@/api/projects";
import type { ItemsResponse, Project } from "@/api/types";
import { Button, EmptyState, ErrorState, LoadingState } from "@/components/ui";
import { useFetch } from "@/hooks/useFetch";
import { toApiError } from "@/lib/api";
import { confirmDialog } from "@/store/confirm";
import { toast } from "@/store/toasts";
import { AppScroll } from "../../shared/AppScroll";
import { SectionHeader } from "../SectionHeader";
import type { AdminSectionProps } from "../types";
import { ProjectForm } from "./ProjectForm";
import { SortableProjectList } from "./SortableProjectList";

export function ProjectsAdmin({ route, navigate }: AdminSectionProps) {
  const { data, loading, error, refetch } = useFetch<ItemsResponse<Project>>(PROJECTS_PATH, {
    query: { status: "all" },
  });
  const [busy, setBusy] = useState(false);
  const projects = data?.items ?? [];

  const run = async (action: () => Promise<unknown>, success?: string) => {
    setBusy(true);
    try {
      await action();
      if (success) toast.success(success);
    } catch (err) {
      toast.error("Action impossible", toApiError(err).message);
    } finally {
      setBusy(false);
      await refetch();
    }
  };

  if (route[0] === "new") {
    return (
      <ProjectForm
        onCancel={() => navigate([])}
        onDone={() => {
          void refetch();
          navigate([]);
        }}
      />
    );
  }

  if (route[0] === "edit") {
    const project = projects.find((p) => String(p.id) === route[1]);
    if (!project) {
      if (loading) return <LoadingState />;
      return (
        <EmptyState
          title="Projet introuvable"
          action={<Button onClick={() => navigate([])}>Retour aux projets</Button>}
        />
      );
    }
    return (
      <ProjectForm
        key={project.id}
        project={project}
        onCancel={() => navigate([])}
        onDone={() => {
          void refetch();
          navigate([]);
        }}
      />
    );
  }

  return (
    <div className="flex h-full flex-col" data-testid="admin-projects">
      <SectionHeader
        title="Projets"
        subtitle="Glissez-déposez pour changer l'ordre d'affichage. Les projets mis en avant apparaissent en premier."
        actions={
          <Button
            variant="primary"
            icon={<Plus size={14} />}
            onClick={() => navigate(["new"])}
            data-testid="admin-project-new"
          >
            Nouveau projet
          </Button>
        }
      />
      <div className="relative min-h-0 flex-1">
        {loading && !data ? (
          <LoadingState />
        ) : error && !data ? (
          <ErrorState error={error} onRetry={refetch} />
        ) : projects.length === 0 ? (
          <EmptyState title="Aucun projet" message="Créez votre premier projet pour l'afficher dans l'app Projets." />
        ) : (
          <AppScroll className="px-6 pb-10">
            <SortableProjectList
              projects={projects}
              busy={busy}
              onReorder={(ids) => run(() => reorderProjects(ids))}
              onEdit={(project) => navigate(["edit", String(project.id)])}
              onToggle={(project, field, value) =>
                run(() => updateProject(project.id, { ...toProjectInput(project), [field]: value }))
              }
              onDelete={async (project) => {
                const ok = await confirmDialog({
                  title: `Supprimer « ${project.title} » ?`,
                  message: "Cette action est définitive. Les images téléversées ne sont pas supprimées.",
                  confirmLabel: "Supprimer",
                  danger: true,
                });
                if (ok) await run(() => deleteProject(project.id), "Projet supprimé");
              }}
            />
          </AppScroll>
        )}
      </div>
    </div>
  );
}

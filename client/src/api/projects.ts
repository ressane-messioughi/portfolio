import { apiFetch } from "@/lib/api";
import type { ItemsResponse, Project, ProjectInput } from "./types";

export const PROJECTS_PATH = "/api/projects";
export const projectPath = (slug: string) => `${PROJECTS_PATH}/${encodeURIComponent(slug)}`;

export function createProject(input: ProjectInput): Promise<Project> {
  return apiFetch<Project>(PROJECTS_PATH, { method: "POST", body: input });
}

/** Remplacement complet : toujours envoyer l'objet entier. */
export function updateProject(id: number, input: ProjectInput): Promise<Project> {
  return apiFetch<Project>(`${PROJECTS_PATH}/${id}`, { method: "PUT", body: input });
}

export function deleteProject(id: number): Promise<void> {
  return apiFetch<void>(`${PROJECTS_PATH}/${id}`, { method: "DELETE" });
}

export function reorderProjects(ids: number[]): Promise<ItemsResponse<Project>> {
  return apiFetch<ItemsResponse<Project>>(`${PROJECTS_PATH}/order`, { method: "PUT", body: { ids } });
}

/** Convertit un projet existant en corps PUT complet (pour les bascules rapides). */
export function toProjectInput(project: Project): ProjectInput {
  return {
    title: project.title,
    slug: project.slug,
    year: project.year,
    tagline: project.tagline,
    description: project.description,
    blocks: project.blocks,
    highlights: project.highlights,
    stack: project.stack,
    coverImage: project.coverImage,
    gallery: project.gallery,
    demoUrl: project.demoUrl,
    repoUrl: project.repoUrl,
    featured: project.featured,
    published: project.published,
  };
}

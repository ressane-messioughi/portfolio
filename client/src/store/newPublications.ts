import { useEffect } from "react";
import { create } from "zustand";
import { POSTS_PATH } from "@/api/blog";
import { PROJECTS_PATH } from "@/api/projects";
import type { ItemsResponse, Paginated, PostSummary, Project } from "@/api/types";
import { useFetch } from "@/hooks/useFetch";
import { useWindowsStore } from "./windows";

/** Apps dont les nouvelles publications sont signalées par une pastille (Dock et bureau). */
export type PublicationApp = "projects" | "blog";

const STORAGE_KEY = "ressane-last-visit";

type Visits = Partial<Record<PublicationApp, string>>;

function readVisits(): Visits {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === "object" ? (parsed as Visits) : {};
  } catch {
    return {};
  }
}

function writeVisits(visits: Visits): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(visits));
  } catch {
    // Stockage indisponible (navigation privée…) : simple confort, on ignore.
  }
}

type State = {
  visits: Visits;
  counts: Record<PublicationApp, number>;
  setCount: (app: PublicationApp, count: number) => void;
  markVisited: (app: PublicationApp) => void;
};

export const useNewPublicationsStore = create<State>()((set, get) => ({
  visits: readVisits(),
  counts: { projects: 0, blog: 0 },
  setCount: (app, count) => set((s) => (s.counts[app] === count ? s : { counts: { ...s.counts, [app]: count } })),
  markVisited: (app) => {
    const visits = { ...get().visits, [app]: new Date().toISOString() };
    writeVisits(visits);
    set((s) => ({ visits, counts: { ...s.counts, [app]: 0 } }));
  },
}));

/** Nombre de nouvelles publications à afficher en pastille (0 = pas de pastille). */
export function useNewPublicationCount(app: string): number {
  return useNewPublicationsStore((s) => (app === "projects" || app === "blog" ? s.counts[app] : 0));
}

const newer = (dates: (string | null)[], since: string | undefined) => {
  if (!since) return 0;
  const limit = Date.parse(since);
  return dates.filter((d) => d !== null && Date.parse(d) > limit).length;
};

/**
 * Calcule côté client les nouvelles publications depuis la dernière visite de chaque app (localStorage).
 * Première visite : la date de référence est posée maintenant (aucune pastille). L'ouverture de l'app remet à zéro.
 */
export function useNewPublicationsWatcher(): void {
  const projects = useFetch<ItemsResponse<Project>>(PROJECTS_PATH);
  const posts = useFetch<Paginated<PostSummary>>(POSTS_PATH, { query: { limit: 50 } });
  const visits = useNewPublicationsStore((s) => s.visits);
  const openApps = useWindowsStore((s) => s.windows.map((w) => w.appId).join(","));

  useEffect(() => {
    const { visits: current, markVisited } = useNewPublicationsStore.getState();
    (["projects", "blog"] as const).forEach((app) => {
      if (!current[app] || openApps.split(",").includes(app)) markVisited(app);
    });
  }, [openApps]);

  useEffect(() => {
    const { setCount } = useNewPublicationsStore.getState();
    if (projects.data)
      setCount(
        "projects",
        newer(
          projects.data.items.map((p) => p.createdAt),
          visits.projects,
        ),
      );
    if (posts.data)
      setCount(
        "blog",
        newer(
          posts.data.items.map((p) => p.publishedAt),
          visits.blog,
        ),
      );
  }, [projects.data, posts.data, visits]);
}

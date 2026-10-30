import { Suspense, lazy, useMemo, useState } from "react";
import { m } from "framer-motion";
import { ChevronLeft, ChevronRight, Clock, Folder, LayoutGrid, List, Search, Star } from "lucide-react";
import { useScrollReveal } from "@/animations";
import { PROJECTS_PATH } from "@/api/projects";
import type { ItemsResponse, Project } from "@/api/types";
import { EmptyState, ErrorState, LoadingState, cn } from "@/components/ui";
import { useFetch } from "@/hooks/useFetch";
import { useWindowsStore } from "@/store/windows";
import type { AppProps } from "../registry";
import { AppScroll } from "../shared/AppScroll";
import { SidebarHeading, SidebarItem } from "../shared/MacSidebar";
import { ProjectCard } from "./ProjectCard";

// Fiche (Markdown) en chunk séparé : la grille, image LCP de #/projets, ne l'attend pas.
const ProjectDetail = lazy(async () => ({ default: (await import("./ProjectDetail")).ProjectDetail }));

type Filter = { kind: "all" } | { kind: "featured" } | { kind: "recent" } | { kind: "tech"; value: string };
type View = "grid" | "list";

/** Couleurs des tags Finder, attribuées aux technologies les plus utilisées. */
const TAG_COLORS = ["#ff453a", "#ff9f0a", "#ffd60a", "#32d74b", "#30b0c7", "#bf5af2", "#98989d"];

function sameFilter(a: Filter, b: Filter): boolean {
  return a.kind === b.kind && (a.kind !== "tech" || (b.kind === "tech" && a.value === b.value));
}

function ListRow({ project, index, onOpen }: { project: Project; index: number; onOpen: () => void }) {
  const reveal = useScrollReveal(index);
  return (
    <m.tr
      {...reveal}
      onClick={onOpen}
      data-testid={`project-card-${project.slug}`}
      className="h-[28px] cursor-pointer text-[13px] odd:bg-white/[0.03] hover:bg-white/[0.07]"
    >
      <td className="truncate pl-3">
        <span className="flex items-center gap-2">
          <Folder size={14} className="shrink-0 text-accent-soft" fill="currentColor" />
          <span className="truncate text-white/90">{project.title}</span>
          {project.featured && <Star size={11} className="shrink-0 text-[#ffd60a]" fill="currentColor" />}
        </span>
      </td>
      <td className="text-white/55 tabular-nums">{project.year ?? "—"}</td>
      <td className="truncate pr-3 text-white/55">{project.stack.join(", ") || "—"}</td>
    </m.tr>
  );
}

export default function ProjectsApp({ windowId, route }: AppProps) {
  const setRoute = useWindowsStore((s) => s.setRoute);
  const { data, loading, error, refetch } = useFetch<ItemsResponse<Project>>(PROJECTS_PATH);
  const [filter, setFilter] = useState<Filter>({ kind: "all" });
  const [view, setView] = useState<View>("grid");
  const [query, setQuery] = useState("");

  // Mis en avant d'abord, puis l'ordre défini dans l'Admin.
  const projects = useMemo(() => {
    const items = data?.items ?? [];
    return [...items.filter((p) => p.featured), ...items.filter((p) => !p.featured)];
  }, [data]);

  const techs = useMemo(() => {
    const counts = new Map<string, number>();
    for (const project of projects) for (const tech of project.stack) counts.set(tech, (counts.get(tech) ?? 0) + 1);
    return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, TAG_COLORS.length);
  }, [projects]);

  const visible = useMemo(() => {
    let list = projects;
    if (filter.kind === "featured") list = list.filter((p) => p.featured);
    if (filter.kind === "recent") list = [...list].sort((a, b) => (b.year ?? 0) - (a.year ?? 0)).slice(0, 6);
    if (filter.kind === "tech") list = list.filter((p) => p.stack.includes(filter.value));
    const q = query.trim().toLowerCase();
    if (q) {
      list = list.filter((p) => `${p.title} ${p.tagline} ${p.stack.join(" ")}`.toLowerCase().includes(q));
    }
    return list;
  }, [filter, projects, query]);

  const slug = route[0];
  const folderName =
    filter.kind === "all"
      ? "Tous les projets"
      : filter.kind === "featured"
        ? "À la une"
        : filter.kind === "recent"
          ? "Récents"
          : filter.value;

  const sidebar = (
    <aside className="hidden min-h-0 flex-col overflow-y-auto px-2.5 pt-1 pb-3 @[600px]:flex" aria-label="Emplacements">
      <SidebarHeading>Favoris</SidebarHeading>
      <SidebarItem
        icon={<Folder size={15} className="text-accent-soft" />}
        label="Tous les projets"
        count={projects.length}
        active={!slug && filter.kind === "all"}
        onClick={() => {
          setFilter({ kind: "all" });
          setRoute(windowId, []);
        }}
        testId="projects-filter-all"
      />
      <SidebarItem
        icon={<Star size={14} className="text-[#ffd60a]" />}
        label="À la une"
        active={!slug && filter.kind === "featured"}
        onClick={() => {
          setFilter({ kind: "featured" });
          setRoute(windowId, []);
        }}
        testId="projects-filter-featured"
      />
      <SidebarItem
        icon={<Clock size={14} className="text-accent-soft" />}
        label="Récents"
        active={!slug && filter.kind === "recent"}
        onClick={() => {
          setFilter({ kind: "recent" });
          setRoute(windowId, []);
        }}
        testId="projects-filter-recent"
      />
      {techs.length > 0 && <SidebarHeading>Tags</SidebarHeading>}
      {techs.map(([tech, count], index) => (
        <SidebarItem
          key={tech}
          icon={<span className="h-[10px] w-[10px] rounded-full" style={{ background: TAG_COLORS[index] }} />}
          label={tech}
          count={count}
          active={!slug && sameFilter(filter, { kind: "tech", value: tech })}
          onClick={() => {
            setFilter({ kind: "tech", value: tech });
            setRoute(windowId, []);
          }}
          testId={`projects-filter-tech-${tech}`}
        />
      ))}
    </aside>
  );

  let main;
  if (slug) {
    main = (
      <Suspense fallback={<LoadingState label="Chargement du projet…" />}>
        <ProjectDetail
          key={slug}
          slug={slug}
          initial={projects.find((p) => p.slug === slug)}
          onBack={() => setRoute(windowId, [])}
        />
      </Suspense>
    );
  } else if (loading && !data) {
    main = <LoadingState label="Chargement des projets…" />;
  } else if (error && !data) {
    main = <ErrorState error={error} onRetry={refetch} />;
  } else if (projects.length === 0) {
    main = <EmptyState title="Projets en préparation" message="Les premiers projets arrivent très bientôt." />;
  } else {
    main = (
      <div className="flex h-full flex-col">
        <div className="flex h-11 shrink-0 items-center gap-2 border-b border-mac-edge px-3 select-none">
          <div className="flex text-white/60">
            <ChevronLeft size={18} />
            <ChevronRight size={18} />
          </div>
          <h1 className="min-w-0 flex-1 truncate text-[14px] font-bold text-white/90">{folderName}</h1>
          <div
            className="flex overflow-hidden rounded-[6px] bg-white/[0.07] p-[2px]"
            role="radiogroup"
            aria-label="Présentation"
          >
            {(
              [
                ["grid", LayoutGrid, "Icônes"],
                ["list", List, "Liste"],
              ] as const
            ).map(([value, Icon, label]) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={view === value}
                aria-label={label}
                title={label}
                onClick={() => setView(value)}
                data-testid={`projects-view-${value}`}
                className={cn(
                  "grid h-[22px] w-[28px] place-items-center rounded-[4px]",
                  view === value ? "bg-white/[0.16] text-white" : "text-white/55 hover:text-white/85",
                )}
              >
                <Icon size={14} />
              </button>
            ))}
          </div>
          <label className="relative hidden sm:block">
            <Search size={13} className="pointer-events-none absolute top-1/2 left-2 -translate-y-1/2 text-white/60" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Rechercher"
              aria-label="Rechercher un projet"
              data-testid="projects-search"
              className="h-[26px] w-44 rounded-[6px] bg-white/[0.07] pr-2 pl-7 text-[12.5px] text-white placeholder:text-white/35 shadow-[inset_0_0_0_0.5px_rgb(255_255_255/0.08)] focus:shadow-[0_0_0_3px_rgb(10_132_255/0.55)] focus-visible:outline-none"
            />
          </label>
        </div>
        <div className="relative min-h-0 flex-1">
          <AppScroll>
            {visible.length === 0 ? (
              <p className="p-10 text-center text-[13px] text-white/60">Aucun projet ne correspond.</p>
            ) : view === "grid" ? (
              <div
                className="grid grid-cols-[repeat(auto-fill,minmax(190px,1fr))] gap-x-3 gap-y-4 px-4 pt-4 pb-24"
                data-testid="projects-list"
              >
                {visible.map((project, index) => (
                  <ProjectCard
                    key={project.id}
                    project={project}
                    index={index}
                    priority={index === 0}
                    onOpen={() => setRoute(windowId, [project.slug])}
                  />
                ))}
              </div>
            ) : (
              <table className="w-full table-fixed border-collapse pb-24" data-testid="projects-list">
                <thead>
                  <tr className="h-[26px] border-b border-white/[0.08] text-left text-[11.5px] font-semibold text-white/60">
                    <th className="w-[45%] pl-3 font-semibold">Nom</th>
                    <th className="w-[12%] font-semibold">Année</th>
                    <th className="font-semibold">Technologies</th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((project, index) => (
                    <ListRow
                      key={project.id}
                      project={project}
                      index={index}
                      onOpen={() => setRoute(windowId, [project.slug])}
                    />
                  ))}
                </tbody>
              </table>
            )}
          </AppScroll>
        </div>
        <div className="flex h-[22px] shrink-0 items-center justify-center border-t border-mac-edge text-[11px] text-white/60 select-none">
          {visible.length} élément{visible.length > 1 ? "s" : ""}
        </div>
      </div>
    );
  }

  return (
    <div className="@container h-full">
      <div className="grid h-full grid-cols-1 @[600px]:grid-cols-[190px_minmax(0,1fr)]">
        {sidebar}
        <section className="relative min-h-0 bg-mac-window" aria-label={folderName}>
          {main}
        </section>
      </div>
    </div>
  );
}

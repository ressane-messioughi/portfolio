import { m } from "framer-motion";
import { Star } from "lucide-react";
import { useScrollReveal } from "@/animations";
import type { Project } from "@/api/types";
import { variantsOf } from "@/lib/imageVariants";
import { TechBadge } from "@/components/ui/TechBadge";
import { assetUrl } from "@/lib/api";
import { ProjectCover } from "./ProjectCover";

/** Vignette façon Finder / Photos : aperçu arrondi, nom centré dessous, sélection au survol. */
export function ProjectCard({
  project,
  index,
  onOpen,
  priority = false,
}: {
  project: Project;
  index: number;
  onOpen: () => void;
  /** Première vignette (image LCP) : ni lazy ni apparition animée, pour qu'elle s'affiche dès son chargement. */
  priority?: boolean;
}) {
  const reveal = useScrollReveal(index);
  return (
    <m.article {...(priority ? {} : reveal)} className="h-full">
      <button
        type="button"
        onClick={onOpen}
        data-testid={`project-card-${project.slug}`}
        className="group flex h-full w-full flex-col items-center gap-2 rounded-[10px] p-2 text-center outline-none hover:bg-white/[0.06] focus-visible:bg-mac-blue/25"
      >
        <span className="relative block aspect-[16/10] w-full overflow-hidden rounded-[8px] bg-mac-elevated shadow-[0_0_0_0.5px_rgb(255_255_255/0.12),0_4px_14px_rgb(0_0_0/0.35)]">
          <ProjectCover
            src={project.coverImage ? assetUrl(project.coverImage) : null}
            variants={variantsOf(project.imageVariants, project.coverImage)}
            title={project.title}
            priority={priority}
          />
          {project.featured && (
            <span className="absolute top-1.5 right-1.5 grid h-5 w-5 place-items-center rounded-full bg-black/45 text-yellow-300 backdrop-blur-md">
              <Star size={11} fill="currentColor" aria-label="À la une" />
            </span>
          )}
        </span>
        <span className="max-w-full">
          <span className="block truncate text-[13px] font-medium text-white/90">{project.title}</span>
          <span className="mt-1 flex flex-wrap items-center justify-center gap-1 text-[11.5px] text-white/60">
            {project.year && <span>{project.year}</span>}
            {project.stack.slice(0, 3).map((tech) => (
              <TechBadge key={tech} name={tech} className="px-1.5 py-0 text-[10.5px]" />
            ))}
          </span>
        </span>
      </button>
    </m.article>
  );
}

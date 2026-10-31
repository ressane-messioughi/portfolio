import { Check, ExternalLink } from "lucide-react";
import { GithubIcon } from "@/components/ui/BrandIcons";
import { projectPath } from "@/api/projects";
import type { Project } from "@/api/types";
import { Badge, LinkButton, ErrorState, LoadingState } from "@/components/ui";
import { ResponsiveImage } from "@/components/ui/ResponsiveImage";
import { variantsOf } from "@/lib/imageVariants";
import { TechBadge } from "@/components/ui/TechBadge";
import { Markdown } from "@/components/ui/Markdown";
import { BlockRenderer } from "@/components/blocks/BlockRenderer";
import { useFetch } from "@/hooks/useFetch";
import { assetUrl } from "@/lib/api";
import { AppScroll } from "../shared/AppScroll";
import { BackButton } from "../shared/BackButton";
import { Toolbar } from "../shared/Toolbar";
import { hostname } from "../shared/format";
import { ProjectCover } from "./ProjectCover";

export function ProjectDetail({ slug, initial, onBack }: { slug: string; initial?: Project; onBack: () => void }) {
  // Le projet est déjà dans la liste en général ; sinon (lien direct) on le charge.
  const { data, loading, error, refetch } = useFetch<Project>(initial ? null : projectPath(slug));
  const project = initial ?? data;

  return (
    <div className="flex h-full flex-col" data-testid="project-detail">
      <Toolbar>
        <BackButton onClick={onBack} label="Tous les projets" />
      </Toolbar>
      <div className="relative min-h-0 flex-1">
        {!project && loading && <LoadingState />}
        {!project && error && (
          <ErrorState
            error={error}
            title={error.code === "NOT_FOUND" ? "Projet introuvable" : undefined}
            onRetry={error.code === "NOT_FOUND" ? undefined : refetch}
          />
        )}
        {project && (
          <AppScroll>
            <div className="mx-auto max-w-3xl px-6 pt-6 pb-24">
              <div className="group relative aspect-[16/8] overflow-hidden rounded-2xl bg-night-800 hairline">
                <ProjectCover
                  src={project.coverImage ? assetUrl(project.coverImage) : null}
                  variants={variantsOf(project.imageVariants, project.coverImage)}
                  sizes="(max-width: 743px) 100vw, 900px"
                  title={project.title}
                  priority
                />
              </div>
              <div className="mt-6 flex flex-wrap items-start justify-between gap-4">
                <div>
                  <h1 className="text-[26px] leading-tight font-bold tracking-tight text-white">{project.title}</h1>
                  {project.tagline && <p className="mt-1.5 text-[15px] text-white/65">{project.tagline}</p>}
                </div>
                <div className="flex gap-2">
                  {project.demoUrl && (
                    <LinkButton href={project.demoUrl} variant="primary" icon={<ExternalLink size={14} />}>
                      {hostname(project.demoUrl)}
                    </LinkButton>
                  )}
                  {project.repoUrl && (
                    <LinkButton href={project.repoUrl} icon={<GithubIcon size={14} />}>
                      Code source
                    </LinkButton>
                  )}
                </div>
              </div>
              <div className="mt-4 flex flex-wrap gap-1.5">
                {project.year && <Badge tone="accent">{project.year}</Badge>}
                {project.stack.map((tech) => (
                  <TechBadge key={tech} name={tech} />
                ))}
              </div>
              {project.description && <Markdown className="mt-6">{project.description}</Markdown>}
              {project.blocks && project.blocks.length > 0 && (
                <div className="mt-8" data-testid="project-blocks">
                  <BlockRenderer blocks={project.blocks} variants={project.imageVariants} title={project.title} />
                </div>
              )}
              {project.highlights.length > 0 && (
                <section className="mt-8">
                  <h2 className="text-[13px] font-semibold tracking-wide text-white/60 uppercase">Points clés</h2>
                  <ul className="mt-3 grid gap-2">
                    {project.highlights.map((item) => (
                      <li key={item} className="flex gap-2.5 text-[14px] leading-relaxed text-white/80">
                        <Check size={16} className="mt-1 shrink-0 text-available" />
                        {item}
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              {project.gallery.length > 0 && (
                <section className="mt-8">
                  <h2 className="text-[13px] font-semibold tracking-wide text-white/60 uppercase">Galerie</h2>
                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    {project.gallery.map((src) => (
                      <a
                        key={src}
                        href={assetUrl(src)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="block overflow-hidden rounded-xl hairline"
                      >
                        <ResponsiveImage
                          src={src}
                          variants={variantsOf(project.imageVariants, src)}
                          sizes="(max-width: 743px) 50vw, 300px"
                          className="h-full w-full object-cover"
                        />
                      </a>
                    ))}
                  </div>
                </section>
              )}
            </div>
          </AppScroll>
        )}
      </div>
    </div>
  );
}

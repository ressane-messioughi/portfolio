import { useEffect, useMemo, useRef, useState } from "react";
import { m } from "framer-motion";
import { ChevronLeft, Clock, ListTree } from "lucide-react";
import { useScrollReveal } from "@/animations";
import { headingAnchor, inlineText, type Block } from "@/api/blocks";
import { postPath } from "@/api/blog";
import type { Post } from "@/api/types";
import { BlockRenderer } from "@/components/blocks/BlockRenderer";
import { cn, ErrorState, LoadingState, ResponsiveImage, variantsOf } from "@/components/ui";
import { TechBadge } from "@/components/ui/TechBadge";
import { Markdown, markdownHeadings } from "@/components/ui/Markdown";
import { useFetch } from "@/hooks/useFetch";
import { AppScroll } from "../shared/AppScroll";
import { formatDate } from "../shared/format";

type TocEntry = { level: 2 | 3; text: string; id: string };

/** Titres h2/h3 d'un document en blocs (colonnes comprises). */
function blockHeadings(blocks: Block[]): TocEntry[] {
  return blocks.flatMap((block): TocEntry[] => {
    if (block.type === "heading" && block.level <= 3)
      return [{ level: block.level as 2 | 3, text: inlineText(block.content), id: headingAnchor(block.id) }];
    if (block.type === "columns") return block.columns.flatMap(blockHeadings);
    return [];
  });
}

/** Table des matières : titre actif suivi au défilement (IntersectionObserver), clic → défilement doux. */
function TableOfContents({ entries, root }: { entries: TocEntry[]; root: HTMLElement | null }) {
  const [active, setActive] = useState<string | null>(null);
  useEffect(() => {
    if (!root || entries.length === 0) return;
    const targets = entries.flatMap((e) => root.querySelector(`#${CSS.escape(e.id)}`) ?? []);
    const observer = new IntersectionObserver(
      (records) => {
        const visible = records
          .filter((r) => r.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]) setActive(visible[0].target.id);
      },
      { root, rootMargin: "0px 0px -70% 0px" },
    );
    targets.forEach((t) => observer.observe(t));
    return () => observer.disconnect();
  }, [entries, root]);

  const jump = (id: string) => {
    const target = root?.querySelector<HTMLElement>(`#${CSS.escape(id)}`);
    if (!target) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    target.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
    setActive(id);
  };
  return (
    <ol className="space-y-0.5 text-[12.5px]" data-testid="post-toc">
      {entries.map((entry) => (
        <li key={entry.id}>
          <button
            type="button"
            onClick={() => jump(entry.id)}
            aria-current={active === entry.id ? "location" : undefined}
            className={cn(
              "w-full rounded-[5px] py-1 pr-2 text-left leading-snug outline-none hover:text-white focus-visible:ring-2 focus-visible:ring-mac-blue/70",
              entry.level === 3 ? "pl-5" : "pl-2",
              active === entry.id ? "text-white" : "text-white/55",
            )}
          >
            {entry.text}
          </button>
        </li>
      ))}
    </ol>
  );
}

/**
 * Article (v1.12, F70) : colonne de lecture ≈ 700 px, interligne 1,65, couverture, temps de lecture, table des
 * matières (h2/h3) en marge sur fenêtre large et repliable sinon. Rend le Markdown comme les blocs. `preview`
 * affiche un état local non enregistré (Admin > Blog, « Aperçu »).
 */
export function PostView({ slug, onBack, preview }: { slug: string; onBack?: () => void; preview?: Post }) {
  const fetched = useFetch<Post>(preview ? null : postPath(slug));
  const post = preview ?? fetched.data;
  const { loading, error, refetch } = fetched;
  const reveal = useScrollReveal(0);
  const scroller = useRef<HTMLDivElement>(null);
  const [root, setRoot] = useState<HTMLDivElement | null>(null);
  useEffect(() => setRoot(scroller.current), [post]);

  const blocks = post?.format === "blocks" && post.blocks ? post.blocks : null;
  const toc = useMemo(
    () => (!post ? [] : blocks ? blockHeadings(blocks) : markdownHeadings(post.content)),
    [post, blocks],
  );

  return (
    <div className="@container flex h-full flex-col" data-testid="post-view">
      {onBack && (
        <div className="flex h-10 shrink-0 items-center border-b border-white/[0.07] px-2">
          <button
            type="button"
            onClick={onBack}
            data-testid="app-back"
            className="inline-flex items-center gap-0.5 rounded-md py-1 pr-2 pl-1 text-[13px] text-[#ff8fb3] hover:bg-white/10"
          >
            <ChevronLeft size={16} /> Articles
          </button>
        </div>
      )}
      <div className="relative min-h-0 flex-1">
        {!preview && loading && !post && <LoadingState />}
        {!preview && error && !post && (
          <ErrorState
            error={error}
            title={error.code === "NOT_FOUND" ? "Article introuvable" : undefined}
            onRetry={error.code === "NOT_FOUND" ? undefined : refetch}
          />
        )}
        {post && (
          <AppScroll ref={scroller} label={post.title}>
            <div className="mx-auto grid max-w-[1100px] grid-cols-1 gap-10 px-6 pt-6 pb-24 @[1000px]:grid-cols-[minmax(0,1fr)_200px] @[1000px]:px-10">
              <m.article {...reveal} key={post.id} className="min-w-0" style={{ contentVisibility: "auto" }}>
                <header className="mx-auto max-w-[700px]">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px] text-white/60">
                    {post.publishedAt && <time dateTime={post.publishedAt}>{formatDate(post.publishedAt)}</time>}
                    {post.publishedAt && <span aria-hidden="true">·</span>}
                    <span className="inline-flex items-center gap-1" data-testid="post-reading-time">
                      <Clock size={12} aria-hidden="true" /> {post.readingTime} min de lecture
                    </span>
                    {post.status === "draft" && (
                      <span className="rounded-full bg-traffic-min/15 px-2 py-0.5 text-[11px] text-[#fcd34d]">
                        Brouillon
                      </span>
                    )}
                  </div>
                  <h1
                    className="mt-3 text-[30px] leading-[1.15] font-bold tracking-tight text-white @[600px]:text-[36px]"
                    data-testid="post-title"
                  >
                    {post.title}
                  </h1>
                  {post.excerpt && <p className="mt-3 text-[17px] leading-[1.55] text-white/65">{post.excerpt}</p>}
                  {post.tags.length > 0 && (
                    <div className="mt-4 flex flex-wrap gap-1.5">
                      {post.tags.map((tag) => (
                        <TechBadge key={tag} name={tag} prefix="#" />
                      ))}
                    </div>
                  )}
                </header>
                {post.coverImage && (
                  <ResponsiveImage
                    src={post.coverImage}
                    variants={variantsOf(post.imageVariants, post.coverImage)}
                    sizes="(max-width: 860px) 100vw, 860px"
                    priority
                    width={1600}
                    height={900}
                    className="mx-auto mt-7 aspect-[16/9] h-auto w-full max-w-[860px] rounded-[12px] object-cover"
                    data-testid="post-cover"
                  />
                )}
                {toc.length >= 2 && (
                  <details className="mx-auto mt-7 max-w-[700px] rounded-[10px] bg-white/[0.05] px-4 py-2.5 @[1000px]:hidden">
                    <summary className="flex cursor-pointer items-center gap-2 text-[13px] font-semibold text-white/80 outline-none">
                      <ListTree size={14} aria-hidden="true" /> Sommaire
                    </summary>
                    <div className="mt-2">
                      <TableOfContents entries={toc} root={root} />
                    </div>
                  </details>
                )}
                <div className="mt-8">
                  {blocks ? (
                    <BlockRenderer blocks={blocks} variants={post.imageVariants} title={post.title} />
                  ) : (
                    <Markdown className="mx-auto max-w-[700px] text-[16px] leading-[1.65]">{post.content}</Markdown>
                  )}
                </div>
              </m.article>
              {toc.length >= 2 && (
                <aside className="hidden @[1000px]:block" aria-label="Sommaire">
                  <div className="sticky top-6">
                    <p className="mb-2 px-2 text-[11px] font-semibold tracking-wide text-white/45 uppercase">
                      Sur cette page
                    </p>
                    <TableOfContents entries={toc} root={root} />
                  </div>
                </aside>
              )}
            </div>
          </AppScroll>
        )}
      </div>
    </div>
  );
}

import { m } from "framer-motion";
import { ChevronLeft, ChevronRight, Clock, FileText } from "lucide-react";
import { useScrollReveal } from "@/animations";
import type { Paginated, PostSummary } from "@/api/types";
import { ResponsiveImage, cn, variantsOf } from "@/components/ui";
import type { UseFetchResult } from "@/hooks/useFetch";
import { tagColor } from "@/lib/techIcons";
import { formatShortDate } from "../shared/format";

export type BlogView = "grid" | "list";

/** Couverture : image de l'article, sinon dégradé aux couleurs de ses tags avec l'initiale du titre. */
function Cover({ post, className }: { post: PostSummary; className?: string }) {
  if (post.coverImage) {
    return (
      <ResponsiveImage
        src={post.coverImage}
        variants={variantsOf(post.imageVariants, post.coverImage)}
        sizes="(max-width: 743px) 100vw, 320px"
        className={cn("object-cover", className)}
      />
    );
  }
  const [a = "#ff6b3d", b = "#8b5cf6"] = post.tags.slice(0, 2).map(tagColor);
  return (
    <span
      aria-hidden="true"
      className={cn("grid place-items-center text-[34px] font-black text-white/90", className)}
      style={{ background: `linear-gradient(135deg, ${a}, ${b === a ? "#8b5cf6" : b})` }}
    >
      <span className="[text-shadow:0_2px_10px_rgb(0_0_0/0.25)]">{post.title.charAt(0).toUpperCase()}</span>
    </span>
  );
}

function TagDots({ tags }: { tags: string[] }) {
  return (
    <span className="flex flex-wrap gap-1">
      {tags.slice(0, 3).map((tag) => (
        <span
          key={tag}
          className="inline-flex items-center gap-1 rounded-full bg-white/[0.07] px-1.5 py-[1px] text-[10.5px] text-white/80"
        >
          <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full" style={{ background: tagColor(tag) }} />
          {tag}
        </span>
      ))}
    </span>
  );
}

function meta(post: PostSummary) {
  return `${post.publishedAt ? formatShortDate(post.publishedAt) : "Brouillon"} · ${post.readingTime} min`;
}

function PostCard({ post, index, onOpen }: { post: PostSummary; index: number; onOpen: () => void }) {
  const reveal = useScrollReveal(index);
  const accent = post.tags[0] ? tagColor(post.tags[0]) : "#ff3d7f";
  return (
    <m.li {...reveal}>
      <button
        type="button"
        onClick={onOpen}
        data-testid={`post-item-${post.slug}`}
        className="group flex h-full w-full flex-col overflow-hidden rounded-[12px] bg-white/[0.04] text-left shadow-[inset_0_0_0_0.5px_var(--color-mac-hairline)] transition-colors outline-none hover:bg-white/[0.07] focus-visible:ring-2 focus-visible:ring-[#ff3d7f]/80"
      >
        <span className="relative block aspect-[16/9] w-full overflow-hidden">
          <Cover
            post={post}
            className="absolute inset-0 h-full w-full transition-transform duration-300 group-hover:scale-[1.03]"
          />
          <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-[3px]" style={{ background: accent }} />
        </span>
        <span className="flex flex-1 flex-col gap-1.5 p-3">
          <span className="line-clamp-2 text-[14px] leading-snug font-semibold text-white">{post.title}</span>
          <span className="line-clamp-2 text-[12px] leading-snug text-white/65">{post.excerpt}</span>
          <span className="mt-auto flex items-center justify-between gap-2 pt-1">
            <TagDots tags={post.tags} />
            <span className="flex shrink-0 items-center gap-1 text-[11px] text-white/60 tabular-nums">
              <Clock size={11} aria-hidden="true" /> {meta(post)}
            </span>
          </span>
        </span>
      </button>
    </m.li>
  );
}

function PostRow({ post, index, onOpen }: { post: PostSummary; index: number; onOpen: () => void }) {
  const reveal = useScrollReveal(index);
  return (
    <m.li {...reveal}>
      <button
        type="button"
        onClick={onOpen}
        data-testid={`post-item-${post.slug}`}
        className="flex w-full items-center gap-3 rounded-[8px] px-2.5 py-2 text-left outline-none odd:bg-white/[0.025] hover:bg-white/[0.06] focus-visible:ring-2 focus-visible:ring-[#ff3d7f]/80"
      >
        <Cover post={post} className="h-10 w-14 shrink-0 rounded-[6px] !text-[16px]" />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13px] font-semibold text-white">{post.title}</span>
          <span className="block truncate text-[12px] text-white/60">{post.excerpt}</span>
        </span>
        <span className="hidden @[620px]:block">
          <TagDots tags={post.tags} />
        </span>
        <span className="w-[110px] shrink-0 text-right text-[11.5px] text-white/60 tabular-nums">{meta(post)}</span>
      </button>
    </m.li>
  );
}

/** Contenu du dossier courant : grille de cartes ou liste, pagination. */
export function PostBrowser({
  posts,
  view,
  onOpen,
  search,
  page,
  onPage,
}: {
  posts: UseFetchResult<Paginated<PostSummary>>;
  view: BlogView;
  onOpen: (slug: string) => void;
  search: string;
  page: number;
  onPage: (page: number) => void;
}) {
  const data = posts.data;
  return (
    <div className="flex h-full min-h-0 flex-col" data-testid="blog-list" data-view={view}>
      <div
        className={cn("min-h-0 flex-1 overflow-y-auto p-4 transition-opacity", posts.loading && data && "opacity-60")}
        role="region"
        aria-label="Articles"
        tabIndex={0}
      >
        {posts.loading && !data ? (
          <p className="py-10 text-center text-[12.5px] text-white/60">Chargement…</p>
        ) : posts.error && !data ? (
          <div className="py-10 text-center text-[12.5px] text-white/60">
            {posts.error.message}
            <button type="button" onClick={() => void posts.refetch()} className="mt-2 block w-full text-[#ff8fb3]">
              Réessayer
            </button>
          </div>
        ) : data && data.items.length === 0 ? (
          <div className="flex flex-col items-center gap-2 py-14 text-white/60" data-testid="empty-state">
            <FileText size={32} strokeWidth={1.3} aria-hidden="true" />
            <p className="text-[13px]">{search ? "Aucun article ne correspond." : "Aucun article pour le moment."}</p>
          </div>
        ) : data ? (
          view === "grid" ? (
            <ul className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-3.5">
              {data.items.map((post, index) => (
                <PostCard key={post.id} post={post} index={index} onOpen={() => onOpen(post.slug)} />
              ))}
            </ul>
          ) : (
            <ul className="flex flex-col">
              {data.items.map((post, index) => (
                <PostRow key={post.id} post={post} index={index} onOpen={() => onOpen(post.slug)} />
              ))}
            </ul>
          )
        ) : null}
      </div>
      {data && data.totalPages > 1 && (
        <nav
          className="flex h-8 shrink-0 items-center justify-center gap-3 border-t border-white/[0.07] text-[11.5px] text-white/60"
          aria-label="Pagination"
        >
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => onPage(page - 1)}
            aria-label="Page précédente"
            className="rounded p-1 hover:bg-white/10 disabled:opacity-30"
          >
            <ChevronLeft size={14} />
          </button>
          <span className="tabular-nums">
            {data.page} / {data.totalPages}
          </span>
          <button
            type="button"
            disabled={page >= data.totalPages}
            onClick={() => onPage(page + 1)}
            aria-label="Page suivante"
            className="rounded p-1 hover:bg-white/10 disabled:opacity-30"
          >
            <ChevronRight size={14} />
          </button>
        </nav>
      )}
    </div>
  );
}

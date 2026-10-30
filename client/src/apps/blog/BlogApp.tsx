import { useState } from "react";
import { ChevronLeft, LayoutGrid, List, Newspaper, Search, Sparkles } from "lucide-react";
import { POSTS_PATH, TAGS_PATH } from "@/api/blog";
import type { ItemsResponse, Paginated, PostSummary, TagCount } from "@/api/types";
import { cn } from "@/components/ui";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { useFetch } from "@/hooks/useFetch";
import { tagColor } from "@/lib/techIcons";
import { useWindowsStore } from "@/store/windows";
import type { AppProps } from "../registry";
import { SidebarHeading, SidebarItem } from "../shared/MacSidebar";
import { PostBrowser, type BlogView } from "./PostBrowser";
import { PostView } from "./PostView";

const PAGE_SIZE = 24;

/** Blog : logiciel propre (identité corail → violet), mise en page Finder : thèmes colorés, grille ou liste, lecture. */
export default function BlogApp({ windowId, route }: AppProps) {
  const setRoute = useWindowsStore((s) => s.setRoute);
  const [page, setPage] = useState(1);
  const [tag, setTag] = useState<string | undefined>();
  const [view, setView] = useState<BlogView>("grid");
  const [search, setSearch] = useState("");
  const q = useDebouncedValue(search.trim(), 350);

  const tags = useFetch<ItemsResponse<TagCount>>(TAGS_PATH);
  const posts = useFetch<Paginated<PostSummary>>(POSTS_PATH, {
    query: { page, limit: PAGE_SIZE, tag, q: q || undefined },
  });

  const slug = route[0];
  // Nombre réel d'articles (un article peut porter plusieurs tags : on ne somme pas les compteurs de tags).
  const all = useFetch<Paginated<PostSummary>>(POSTS_PATH, { query: { page: 1, limit: 1 } });
  const total = all.data?.total;

  const selectTag = (value: string | undefined) => {
    setTag(value);
    setPage(1);
    setRoute(windowId, []);
  };

  return (
    <div className="@container h-full" data-testid="blog-app">
      <div className="grid h-full grid-cols-1 @[640px]:grid-cols-[200px_minmax(0,1fr)]">
        <aside className="hidden min-h-0 flex-col overflow-y-auto px-2.5 pt-1 pb-3 @[640px]:flex" aria-label="Thèmes">
          <SidebarHeading>Blog</SidebarHeading>
          <SidebarItem
            icon={<Sparkles size={14} className="text-[#ff5c8a]" />}
            label="Tous les articles"
            count={total}
            active={!tag}
            onClick={() => selectTag(undefined)}
            testId="blog-folder-all"
          />
          {(tags.data?.items.length ?? 0) > 0 && <SidebarHeading>Thèmes</SidebarHeading>}
          {tags.data?.items.map((item) => (
            <SidebarItem
              key={item.tag}
              icon={
                <span
                  aria-hidden="true"
                  className="h-2.5 w-2.5 rounded-full ring-1 ring-black/20"
                  style={{ background: tagColor(item.tag) }}
                />
              }
              label={item.tag}
              count={item.count}
              active={tag === item.tag}
              onClick={() => selectTag(tag === item.tag ? undefined : item.tag)}
              testId={`blog-folder-${item.tag}`}
            />
          ))}
        </aside>

        <section className="flex min-h-0 flex-col bg-mac-window" aria-label={slug ? "Article" : "Articles"}>
          <div className="flex h-12 shrink-0 items-center gap-2 border-b border-white/[0.07] px-3">
            {slug ? (
              <button
                type="button"
                onClick={() => setRoute(windowId, [])}
                data-testid="app-back"
                className="inline-flex items-center gap-0.5 rounded-md py-1 pr-2 pl-1 text-[13px] font-medium text-[#ff8fb3] hover:bg-white/10"
              >
                <ChevronLeft size={16} aria-hidden="true" /> Articles
              </button>
            ) : (
              <h2 className="flex min-w-0 items-center gap-2 text-[14px] font-semibold text-white">
                {tag ? (
                  <span aria-hidden="true" className="h-3 w-3 rounded-full" style={{ background: tagColor(tag) }} />
                ) : (
                  <Newspaper size={15} className="text-[#ff5c8a]" aria-hidden="true" />
                )}
                <span className="truncate">{tag ?? "Tous les articles"}</span>
                {posts.data && (
                  <span className="text-[12px] font-normal text-white/60 tabular-nums">{posts.data.total}</span>
                )}
              </h2>
            )}
            <div className="ml-auto flex items-center gap-2">
              {!slug && (
                <div
                  role="radiogroup"
                  aria-label="Présentation"
                  className="flex rounded-[7px] bg-white/[0.07] p-[2px] shadow-[inset_0_0_0_0.5px_var(--color-mac-hairline)]"
                >
                  {(
                    [
                      ["grid", "Grille", LayoutGrid],
                      ["list", "Liste", List],
                    ] as const
                  ).map(([value, label, Icon]) => (
                    <button
                      key={value}
                      type="button"
                      role="radio"
                      aria-checked={view === value}
                      aria-label={label}
                      onClick={() => setView(value)}
                      data-testid={`blog-view-${value}`}
                      className={cn(
                        "grid h-[22px] w-[28px] place-items-center rounded-[5px] text-white/70",
                        view === value && "bg-mac-segment text-white shadow-[0_1px_2px_rgb(0_0_0/0.25)]",
                      )}
                    >
                      <Icon size={13} aria-hidden="true" />
                    </button>
                  ))}
                </div>
              )}
              <label className="relative block">
                <Search
                  size={13}
                  aria-hidden="true"
                  className="pointer-events-none absolute top-1/2 left-2 -translate-y-1/2 text-white/60"
                />
                <input
                  value={search}
                  onChange={(event) => {
                    setSearch(event.target.value);
                    setPage(1);
                    if (slug) setRoute(windowId, []);
                  }}
                  placeholder="Rechercher"
                  aria-label="Rechercher un article"
                  maxLength={100}
                  data-testid="blog-search"
                  className="h-[26px] w-[150px] rounded-[7px] bg-white/[0.07] pr-2 pl-7 text-[12.5px] text-white shadow-[inset_0_0_0_0.5px_var(--color-mac-hairline)] placeholder:text-white/40 focus:shadow-[0_0_0_3px_rgb(255_61_127/0.45)] focus-visible:outline-none @[760px]:w-[200px]"
                />
              </label>
            </div>
          </div>
          <div className="relative min-h-0 flex-1">
            {slug ? (
              <PostView key={slug} slug={slug} />
            ) : (
              <PostBrowser
                posts={posts}
                view={view}
                onOpen={(next) => setRoute(windowId, [next])}
                search={search}
                page={page}
                onPage={setPage}
              />
            )}
          </div>
        </section>
      </div>
    </div>
  );
}

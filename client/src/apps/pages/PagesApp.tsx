import { ChevronLeft, FileText } from "lucide-react";
import { PAGES_PATH, type Page } from "@/api/v112";
import type { ItemsResponse } from "@/api/types";
import { BlockRenderer } from "@/components/blocks/BlockRenderer";
import { EmptyState, ErrorState, LoadingState, ResponsiveImage, variantsOf } from "@/components/ui";
import { useFetch } from "@/hooks/useFetch";
import { assetUrl } from "@/lib/api";
import { useWindowsStore } from "@/store/windows";
import { AppScroll } from "../shared/AppScroll";
import type { AppProps } from "../types";

/** Une page publiée (ou l'état local en aperçu dans l'Admin). */
export function PageView({ page }: { page: Page }) {
  return (
    <article className="pb-24" data-testid="page-view">
      {page.coverImage && (
        <ResponsiveImage
          src={page.coverImage}
          variants={variantsOf(page.imageVariants, page.coverImage)}
          sizes="100vw"
          priority
          width={1600}
          height={600}
          className="aspect-[16/6] h-auto w-full object-cover"
        />
      )}
      <header className="mx-6 pt-8 sm:mx-auto sm:max-w-[700px]">
        <h1
          className="text-[32px] leading-[1.15] font-bold tracking-tight text-white [unicode-bidi:isolate]"
          data-testid="page-title"
        >
          {page.title}
        </h1>
        {page.description && (
          <p className="mt-3 text-[17px] leading-[1.55] text-white/65 [unicode-bidi:isolate]">{page.description}</p>
        )}
      </header>
      <div className="mt-8 px-6">
        <BlockRenderer blocks={page.blocks ?? []} variants={page.imageVariants} title={page.title} />
      </div>
    </article>
  );
}

function PageReader({ slug, onBack }: { slug: string; onBack: () => void }) {
  const { data, loading, error, refetch } = useFetch<Page>(`${PAGES_PATH}/${encodeURIComponent(slug)}`);
  return (
    <div className="flex h-full flex-col">
      <div className="flex h-10 shrink-0 items-center border-b border-white/[0.07] px-2">
        <button
          type="button"
          onClick={onBack}
          data-testid="app-back"
          className="inline-flex items-center gap-0.5 rounded-md py-1 pr-2 pl-1 text-[13px] text-mac-blue hover:bg-white/10"
        >
          <ChevronLeft size={16} /> Pages
        </button>
      </div>
      <div className="relative min-h-0 flex-1">
        {loading && !data && <LoadingState />}
        {error && !data && (
          <ErrorState
            error={error}
            title={error.code === "NOT_FOUND" ? "Page introuvable" : undefined}
            onRetry={error.code === "NOT_FOUND" ? undefined : refetch}
          />
        )}
        {data && (
          <AppScroll label={data.title}>
            <PageView page={data} />
          </AppScroll>
        )}
      </div>
    </div>
  );
}

/** Liste des pages publiées, en vignettes façon document Pages. */
function PageList({ onOpen }: { onOpen: (slug: string) => void }) {
  const { data, loading, error, refetch } = useFetch<ItemsResponse<Page>>(PAGES_PATH);
  const pages = (data?.items ?? []).filter((page) => page.status === "published");
  if (loading && !data) return <LoadingState />;
  if (error && !data) return <ErrorState error={error} onRetry={refetch} />;
  if (pages.length === 0) return <EmptyState title="Aucune page" message="Aucune page n'est publiée pour le moment." />;
  return (
    <AppScroll label="Pages">
      <div className="mx-auto max-w-5xl px-7 pt-6 pb-12" data-testid="pages-list">
        <h1 className="text-[22px] font-bold tracking-tight text-white">Pages</h1>
        <ul className="mt-6 grid grid-cols-[repeat(auto-fill,minmax(170px,1fr))] gap-x-6 gap-y-7">
          {pages.map((page) => (
            <li key={page.id}>
              <button
                type="button"
                onClick={() => onOpen(page.slug)}
                data-testid={`pages-item-${page.slug}`}
                className="group flex w-full flex-col items-center gap-2 rounded-[10px] p-2 text-center outline-none hover:bg-white/[0.05] focus-visible:ring-2 focus-visible:ring-mac-blue/70"
              >
                <span className="grid aspect-[3/4] w-full place-items-center overflow-hidden rounded-[6px] bg-white shadow-[0_2px_10px_rgb(0_0_0/0.35)]">
                  {page.coverImage ? (
                    <img src={assetUrl(page.coverImage)} alt="" loading="lazy" className="h-full w-full object-cover" />
                  ) : (
                    <FileText size={40} className="text-[#c7c7cc]" aria-hidden="true" />
                  )}
                </span>
                <span className="line-clamp-2 text-[13px] font-medium text-white/90 [unicode-bidi:isolate]">
                  {page.title}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </AppScroll>
  );
}

/** App Pages (v1.12) : pages libres en blocs. Route `#/page/<slug>`. */
export default function PagesApp({ windowId, route }: AppProps) {
  const setRoute = useWindowsStore((s) => s.setRoute);
  const slug = route[0];
  return (
    <div className="h-full bg-mac-window" data-testid="pages-app">
      {slug ? (
        <PageReader slug={slug} onBack={() => setRoute(windowId, [])} />
      ) : (
        <PageList onOpen={(next) => setRoute(windowId, [next])} />
      )}
    </div>
  );
}

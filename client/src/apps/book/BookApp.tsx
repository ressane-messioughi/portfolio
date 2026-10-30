import { useMemo } from "react";
import { BookOpen, ChevronLeft } from "lucide-react";
import { ResponsiveImage } from "@/components/ui/ResponsiveImage";
import { useFetch } from "@/hooks/useFetch";
import { useWindowsStore } from "@/store/windows";
import type { AppProps } from "../types";
import { COMICS_PATH, comicPath, isMediaUrl, type Comic, type ComicSummary } from "./comics";
import { ComicReader } from "./ComicReader";

function Library({ onOpen }: { onOpen: (slug: string) => void }) {
  const { data, loading, error } = useFetch<ComicSummary[] | { items: ComicSummary[] }>(COMICS_PATH);
  const comics = useMemo(() => (Array.isArray(data) ? data : (data?.items ?? [])), [data]);

  return (
    <div className="h-full overflow-y-auto bg-mac-window" data-testid="book-library">
      <div className="mx-auto max-w-5xl px-7 pt-6 pb-12">
        <h1 className="text-[22px] font-bold tracking-tight text-white">Bibliothèque</h1>
        <p className="mt-0.5 text-[13px] text-white/65">Bandes dessinées de Ressane</p>
        {error && <p className="mt-8 text-[13px] text-white/70">Impossible de charger la bibliothèque.</p>}
        {!error && !loading && comics.length === 0 && (
          <div className="mt-16 flex flex-col items-center gap-2 text-center">
            <BookOpen size={40} className="text-white/40" aria-hidden="true" />
            <p className="text-[14px] text-white/75">Aucun album pour le moment.</p>
          </div>
        )}
        <ul className="mt-6 grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-x-6 gap-y-8">
          {comics.map((comic) => (
            <li key={comic.id}>
              <button
                type="button"
                onClick={() => onOpen(comic.slug)}
                className="group flex w-full cursor-pointer flex-col gap-2 rounded-[6px] text-left outline-none focus-visible:ring-2 focus-visible:ring-mac-blue focus-visible:ring-offset-4 focus-visible:ring-offset-mac-window"
                data-testid="book-album"
                data-slug={comic.slug}
              >
                <span className="relative block aspect-[2/3] w-full overflow-hidden rounded-[3px_6px_6px_3px] bg-[#2c2c2e] shadow-[0_10px_24px_-8px_rgb(0_0_0/0.6),0_0_0_0.5px_rgb(0_0_0/0.4)] transition-transform motion-safe:group-hover:-translate-y-1">
                  {isMediaUrl(comic.coverUrl) ? (
                    <ResponsiveImage
                      src={comic.coverUrl}
                      variants={comic.imageVariants[comic.coverUrl]}
                      sizes="180px"
                      alt=""
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <span className="grid h-full place-items-center bg-gradient-to-br from-[#ff9f0a] to-[#ff375f] px-3 text-center text-[15px] font-bold text-white">
                      {comic.title}
                    </span>
                  )}
                  {/* Reliure : ombre sur le bord gauche, comme un livre. */}
                  <span
                    className="pointer-events-none absolute inset-y-0 left-0 w-2 bg-gradient-to-r from-black/35 to-transparent"
                    aria-hidden="true"
                  />
                </span>
                <span className="truncate text-[13px] font-medium text-white">{comic.title}</span>
                <span className="-mt-1.5 text-[12px] text-white/65">
                  {comic.pageCount} page{comic.pageCount > 1 ? "s" : ""}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function Reader({ slug, onBack }: { slug: string; onBack: () => void }) {
  const { data, loading, error } = useFetch<Comic>(comicPath(slug));
  return (
    <div className="flex h-full flex-col bg-[#1c1c1e]" data-theme="dark">
      <div className="flex h-10 shrink-0 items-center gap-2 border-b border-white/[0.08] px-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex cursor-pointer items-center gap-0.5 rounded-md py-1 pr-2 pl-1 text-[13px] text-white/75 outline-none hover:bg-white/10 hover:text-white focus-visible:ring-2 focus-visible:ring-mac-blue"
          data-testid="book-back"
        >
          <ChevronLeft size={16} aria-hidden="true" /> Bibliothèque
        </button>
        <h2 className="min-w-0 flex-1 truncate text-center text-[13px] font-semibold text-white/90">
          {data?.title ?? ""}
        </h2>
        <span className="w-[110px]" aria-hidden="true" />
      </div>
      <div className="min-h-0 flex-1">
        {loading && <p className="p-6 text-[13px] text-white/70">Chargement…</p>}
        {error && (
          <p className="p-6 text-[13px] text-white/75">
            {error.status === 404 ? "Cet album n'existe pas ou n'est pas publié." : "Impossible de charger l'album."}
          </p>
        )}
        {data && <ComicReader key={data.id} comic={data} />}
      </div>
    </div>
  );
}

/** App Livre : bibliothèque d'albums puis lecteur. Route `#/livre[/slug]`. */
export default function BookApp({ windowId, route }: AppProps) {
  const setRoute = useWindowsStore((s) => s.setRoute);
  const slug = route[0];
  return (
    <div className="h-full" data-testid="book-app">
      {slug ? (
        <Reader slug={slug} onBack={() => setRoute(windowId, [])} />
      ) : (
        <Library onOpen={(next) => setRoute(windowId, [next])} />
      )}
    </div>
  );
}

import { Clock, X } from "lucide-react";
import { AppScroll } from "../../shared/AppScroll";
import { useBookmarks, useBrowserHistory } from "../browserStore";
import { externalHost, FAVORITES } from "../sites";

const tileShadow = "shadow-[0_2px_8px_rgb(0_0_0/0.3),inset_0_0_0_0.5px_rgb(255_255_255/0.2)]";

function Tile({
  title,
  letter,
  color,
  onOpen,
  onRemove,
}: {
  title: string;
  letter: string;
  color: string;
  onOpen: () => void;
  onRemove?: () => void;
}) {
  return (
    <li className="group relative">
      <button
        type="button"
        onClick={onOpen}
        className="flex w-[86px] flex-col items-center gap-2 rounded-[10px] p-1 outline-none focus-visible:ring-2 focus-visible:ring-mac-blue/70"
      >
        <span
          aria-hidden="true"
          className={`grid h-[68px] w-[68px] place-items-center rounded-[14px] text-[26px] font-bold text-[#fff] transition-transform group-hover:scale-105 motion-reduce:transition-none ${tileShadow}`}
          style={{ background: color }}
        >
          {letter}
        </span>
        <span className="line-clamp-2 w-full text-center text-[12px] leading-tight text-white/85">{title}</span>
      </button>
      {onRemove && (
        <button
          type="button"
          onClick={onRemove}
          aria-label={`Retirer ${title} des favoris`}
          className="absolute top-0 right-1 grid h-5 w-5 place-items-center rounded-full bg-[#3a3a3c] text-[#fff] opacity-0 shadow outline-none group-hover:opacity-100 focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-mac-blue/70"
        >
          <X size={11} strokeWidth={2.6} aria-hidden="true" />
        </button>
      )}
    </li>
  );
}

const PALETTE = ["#5e5ce6", "#30a46c", "#ff9f0a", "#bf5af2", "#ff375f", "#ff9500", "#30b0c7"];
const colorFor = (text: string) => PALETTE[[...text].reduce((sum, c) => sum + c.charCodeAt(0), 0) % PALETTE.length];

/** Page de démarrage de Safari : Favoris (par défaut + ajoutés), historique de la session, rapport de confidentialité. */
export function StartPage({ onOpen }: { onOpen: (url: string) => void }) {
  const bookmarks = useBookmarks((s) => s.bookmarks);
  const removeBookmark = useBookmarks((s) => s.remove);
  const visits = useBrowserHistory((s) => s.visits);
  const clearHistory = useBrowserHistory((s) => s.clear);

  return (
    <AppScroll label="Page de démarrage">
      <div className="mx-auto max-w-[680px] px-8 pt-14 pb-10" data-testid="safari-start">
        <h2 className="mb-4 text-[19px] font-bold text-white">Favoris</h2>
        <ul className="flex flex-wrap gap-x-5 gap-y-4" data-testid="safari-favorites">
          {FAVORITES.map((fav) => (
            <Tile
              key={fav.url}
              title={fav.title}
              letter={fav.letter}
              color={fav.color}
              onOpen={() => onOpen(fav.url)}
            />
          ))}
          {bookmarks.map((bookmark) => {
            const host = externalHost(bookmark.url);
            return (
              <Tile
                key={bookmark.url}
                title={bookmark.title}
                letter={host.charAt(0).toUpperCase()}
                color={colorFor(host)}
                onOpen={() => onOpen(bookmark.url)}
                onRemove={() => removeBookmark(bookmark.url)}
              />
            );
          })}
        </ul>

        {visits.length > 0 && (
          <section className="mt-10" aria-labelledby="safari-history-title" data-testid="safari-history">
            <div className="mb-3 flex items-baseline justify-between">
              <h2 id="safari-history-title" className="text-[19px] font-bold text-white">
                Historique de la session
              </h2>
              <button type="button" onClick={clearHistory} className="text-[12px] text-mac-accent hover:underline">
                Effacer
              </button>
            </div>
            <ul className="overflow-hidden rounded-[12px] bg-white/[0.05] shadow-[inset_0_0_0_0.5px_var(--color-mac-hairline)]">
              {visits.slice(0, 8).map((visit) => (
                <li key={visit.url} className="border-b border-white/[0.06] last:border-0">
                  <button
                    type="button"
                    onClick={() => onOpen(visit.url)}
                    className="flex w-full items-center gap-3 px-3.5 py-2 text-left outline-none hover:bg-white/[0.05] focus-visible:ring-2 focus-visible:ring-mac-blue/70 focus-visible:ring-inset"
                  >
                    <Clock size={13} className="shrink-0 text-white/45" aria-hidden="true" />
                    <span className="min-w-0 flex-1 truncate text-[13px] text-white/90">{visit.title}</span>
                    <span className="shrink-0 text-[12px] text-white/60">{externalHost(visit.url)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

        <h2 className="mt-10 mb-3 text-[19px] font-bold text-white">Rapport de confidentialité</h2>
        <p className="rounded-[12px] bg-white/[0.05] p-4 text-[12.5px] leading-relaxed text-white/70 shadow-[inset_0_0_0_0.5px_var(--color-mac-hairline)]">
          Les sites s'affichent directement depuis leurs serveurs, dans un cadre isolé qui ne peut ni lire le portfolio
          ni le quitter. Un site qui refuse l'affichage intégré s'ouvre dans un vrai onglet. GitHub, LinkedIn et YouTube
          sont des pages construites par le portfolio.
        </p>
      </div>
    </AppScroll>
  );
}

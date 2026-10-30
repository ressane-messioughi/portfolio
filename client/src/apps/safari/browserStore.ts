import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

export type PageRef = { url: string; title: string };

const MAX_BOOKMARKS = 30;
const MAX_HISTORY = 50;

/** Favoris ajoutés par le visiteur (localStorage, ce navigateur seulement). */
type BookmarksState = {
  bookmarks: PageRef[];
  toggle: (page: PageRef) => void;
  remove: (url: string) => void;
};

export const useBookmarks = create<BookmarksState>()(
  persist(
    (set, get) => ({
      bookmarks: [],
      toggle: (page) => {
        const { bookmarks } = get();
        set({
          bookmarks: bookmarks.some((b) => b.url === page.url)
            ? bookmarks.filter((b) => b.url !== page.url)
            : [...bookmarks, page].slice(-MAX_BOOKMARKS),
        });
      },
      remove: (url) => set({ bookmarks: get().bookmarks.filter((b) => b.url !== url) }),
    }),
    {
      name: "safari_bookmarks",
      storage: createJSONStorage(() => localStorage),
      partialize: ({ bookmarks }) => ({ bookmarks }),
      // Données locales modifiables à la main : on ne garde que des entrées https bien formées.
      merge: (persisted, current) => {
        const raw = (persisted as { bookmarks?: unknown } | undefined)?.bookmarks;
        const bookmarks = Array.isArray(raw)
          ? raw
              .filter(
                (b): b is PageRef =>
                  typeof b === "object" &&
                  b !== null &&
                  typeof (b as PageRef).url === "string" &&
                  /^https:\/\//.test((b as PageRef).url) &&
                  typeof (b as PageRef).title === "string",
              )
              .slice(-MAX_BOOKMARKS)
          : [];
        return { ...current, bookmarks };
      },
    },
  ),
);

/** Historique de la session (mémoire seulement : effacé au rechargement), page la plus récente en tête. */
type HistoryState = {
  visits: PageRef[];
  /** Domaines déjà affichés dans la session (bandeau « Site externe » au premier affichage). */
  seenHosts: string[];
  record: (page: PageRef) => void;
  markSeen: (host: string) => void;
  clear: () => void;
};

export const useBrowserHistory = create<HistoryState>()((set, get) => ({
  visits: [],
  seenHosts: [],
  record: (page) => {
    const visits = [page, ...get().visits.filter((v) => v.url !== page.url)].slice(0, MAX_HISTORY);
    set({ visits });
  },
  markSeen: (host) => {
    if (!get().seenHosts.includes(host)) set({ seenHosts: [...get().seenHosts, host] });
  },
  clear: () => set({ visits: [] }),
}));

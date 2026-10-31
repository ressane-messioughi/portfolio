import { memo, useMemo, useState } from "react";
import { AnimatePresence, m } from "framer-motion";
import { useMotionPreset } from "@/animations";
import { visibleApps, type AppDefinition, type AppId } from "@/apps/registry";
import { normalize } from "@/os/spotlightSearch";
import { useIsAuthenticated } from "@/store/auth";
import { HomeIcon, IconImage } from "./HomeIcon";
import { iconFocus, useLaunch } from "./interaction";
import { useLaunchStore } from "./launch";
import type { HomeLayout } from "./layout";
import { GlassSearch } from "./SpotlightPage";

/** Catégories automatiques de la Bibliothèque d'apps (ordre d'affichage) ; les apps non classées vont dans « Autres ». */
const CATEGORIES: { title: string; apps: AppId[] }[] = [
  { title: "Productivité", apps: ["projects", "cv", "notes", "blog", "about", "calendar", "preview"] },
  { title: "Réseaux sociaux", apps: ["messages", "contact"] },
  { title: "Utilitaires", apps: ["terminal", "safari", "calculator", "binary", "assistant", "privacy", "admin", "login"] },
  { title: "Divertissement", apps: ["music", "quicktime", "arcade", "snake", "chess", "tetris"] },
  { title: "Navigation", apps: ["maps", "earth"] },
  { title: "Éducation", apps: ["skull"] },
];

type Folder = { title: string; apps: AppDefinition[] };

/**
 * Dossier 2×2 : trois grandes icônes qui ouvrent l'app, puis (au-delà de quatre apps) un carré de quatre petites
 * icônes qui déplie la catégorie. Comme sur iOS.
 */
function CategoryFolder({ folder, size, onExpand }: { folder: Folder; size: number; onExpand: () => void }) {
  const launch = useLaunch();
  const overflow = folder.apps.length > 4;
  const big = overflow ? folder.apps.slice(0, 3) : folder.apps;
  const cell = Math.round(size * 0.92);
  return (
    <section aria-label={folder.title} data-testid="app-library-folder" className="flex flex-col items-center">
      <div className="grid grid-cols-2 gap-[10px] rounded-[24px] bg-[rgb(30_30_30/0.45)] p-[12px] backdrop-blur-xl">
        {big.map((app) => (
          <button
            key={app.id}
            type="button"
            aria-label={app.title}
            onClick={(event) => launch(app, event)}
            data-testid={`app-library-app-${app.id}`}
            className={iconFocus}
          >
            <IconImage app={app} size={cell} />
          </button>
        ))}
        {overflow && (
          <button
            type="button"
            onClick={onExpand}
            aria-label={`${folder.title} : ${folder.apps.length} apps, afficher tout`}
            data-testid="app-library-more"
            className={`grid grid-cols-2 gap-[4px] p-[4px] ${iconFocus}`}
            style={{ width: cell, height: cell }}
          >
            {folder.apps.slice(3, 7).map((app) => (
              <IconImage key={app.id} app={app} size={(cell - 12) / 2} />
            ))}
          </button>
        )}
      </div>
      <h3 className="mt-1.5 text-[13px] font-medium text-[#fff] drop-shadow-[0_1px_2px_rgb(0_0_0/0.5)]">
        {folder.title}
      </h3>
    </section>
  );
}

/** Liste alphabétique (champ de recherche actif), sur verre, avec index des initiales comme iOS. */
function AlphabeticalList({ apps }: { apps: AppDefinition[] }) {
  const launch = useLaunch();
  const sorted = [...apps].sort((a, b) => a.title.localeCompare(b.title, "fr"));
  if (sorted.length === 0)
    return <p className="mt-10 text-center text-[17px] text-[rgb(255_255_255/0.8)]">Aucun résultat</p>;
  return (
    <ul
      className="overflow-hidden rounded-[14px] bg-[rgb(30_30_30/0.55)] backdrop-blur-xl"
      role="list"
      data-testid="app-library-list"
    >
      {sorted.map((app) => (
        <li key={app.id} className="group/row">
          <button
            type="button"
            onClick={(event) => launch(app, event)}
            data-testid={`app-library-row-${app.id}`}
            className="flex min-h-[56px] w-full items-center gap-3 px-3 text-left text-[#fff] outline-none active:bg-[rgb(255_255_255/0.1)] focus-visible:bg-[rgb(255_255_255/0.12)]"
          >
            <IconImage app={app} size={40} />
            <span className="flex-1 border-b border-[rgb(255_255_255/0.12)] py-4 text-[17px] group-last/row:border-b-0">
              {app.title}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/**
 * Bibliothèque d'apps (v1.12), page la plus à droite : Suggestions (apps récentes), catégories automatiques en dossiers
 * 2×2, recherche → liste alphabétique filtrée. Une catégorie dépliée s'affiche en grille par-dessus (preset `iosPage`).
 */
export const AppLibrary = memo(function AppLibrary({ layout }: { layout: HomeLayout }) {
  const authenticated = useIsAuthenticated();
  const recents = useLaunchStore((s) => s.recents);
  const [query, setQuery] = useState("");
  const [listMode, setListMode] = useState(false);
  const [expanded, setExpanded] = useState<Folder | null>(null);
  const fade = useMotionPreset("fade");

  const all = useMemo(
    () => visibleApps(authenticated).filter((app) => !(authenticated && app.id === "login")),
    [authenticated],
  );
  const folders = useMemo<Folder[]>(() => {
    const byId = new Map(all.map((app) => [app.id, app]));
    const pick = (ids: AppId[]) => ids.flatMap((id) => byId.get(id) ?? []);
    const classified = new Set(CATEGORIES.flatMap((c) => c.apps));
    const suggestions = pick(recents.length ? recents : ["projects", "messages", "safari", "cv"]).slice(0, 4);
    return [
      { title: "Suggestions", apps: suggestions },
      ...CATEGORIES.map((c) => ({ title: c.title, apps: pick(c.apps) })),
      { title: "Autres", apps: all.filter((app) => !classified.has(app.id)) },
    ].filter((folder) => folder.apps.length > 0);
  }, [all, recents]);

  const terms = normalize(query.trim());
  const filtered = terms ? all.filter((app) => normalize(app.title).includes(terms)) : all;
  const size = Math.min(layout.icon, 60);

  return (
    <div
      className="relative flex h-full flex-col px-[max(16px,env(safe-area-inset-left))] pt-2"
      data-testid="app-library"
    >
      <div className="flex items-center gap-2">
        <div className="flex-1">
          <GlassSearch
            value={query}
            onChange={setQuery}
            onFocus={() => setListMode(true)}
            placeholder="Bibliothèque d'apps"
            testId="app-library-search"
          />
        </div>
        {listMode && (
          <button
            type="button"
            onClick={() => {
              setListMode(false);
              setQuery("");
            }}
            data-testid="app-library-cancel"
            className="h-11 px-1 text-[17px] text-[#fff] outline-none focus-visible:underline"
          >
            Annuler
          </button>
        )}
      </div>
      <div className="mt-4 min-h-0 flex-1 overflow-y-auto overscroll-contain pb-6">
        {listMode ? (
          <AlphabeticalList apps={filtered} />
        ) : (
          <div
            className="grid gap-x-5 gap-y-4"
            style={{ gridTemplateColumns: `repeat(${layout.form === "tablet" ? 4 : 2}, minmax(0, 1fr))` }}
          >
            {folders.map((folder) => (
              <CategoryFolder key={folder.title} folder={folder} size={size} onExpand={() => setExpanded(folder)} />
            ))}
          </div>
        )}
      </div>
      <AnimatePresence>
        {expanded && (
          <m.div
            key="expanded"
            {...fade}
            role="dialog"
            aria-label={expanded.title}
            data-testid="app-library-expanded"
            onClick={() => setExpanded(null)}
            onKeyDown={(event) => event.key === "Escape" && setExpanded(null)}
            className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-[rgb(0_0_0/0.35)] px-6 backdrop-blur-2xl"
          >
            <h2 className="mb-4 text-[28px] font-bold text-[#fff]">{expanded.title}</h2>
            <div
              className="grid grid-cols-3 gap-x-6 gap-y-5 rounded-[32px] bg-[rgb(255_255_255/0.12)] p-6"
              onClick={(event) => event.stopPropagation()}
            >
              {expanded.apps.map((app) => (
                <HomeIcon key={app.id} app={app} size={size} testId={`app-library-expanded-${app.id}`} />
              ))}
            </div>
          </m.div>
        )}
      </AnimatePresence>
    </div>
  );
});

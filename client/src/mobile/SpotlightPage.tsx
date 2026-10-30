import { memo, useState } from "react";
import { Search } from "lucide-react";
import { getApp } from "@/apps/registry";
import { cn } from "@/components/ui";
import { useSpotlightResults, type SpotlightResult } from "@/os/spotlightSearch";
import { useWindowsStore } from "@/store/windows";
import { HomeIcon } from "./HomeIcon";
import { useLaunchStore } from "./launch";
import type { HomeLayout } from "./layout";
import { HomeWidget } from "./widgets";

/** Suggestions par défaut tant que le visiteur n'a rien ouvert (puis apps récentes). */
const DEFAULT_SUGGESTIONS = ["projects", "cv", "messages", "about"] as const;

/** Champ de recherche iOS sur verre (page Spotlight et Bibliothèque d'apps). */
export function GlassSearch({
  value,
  onChange,
  placeholder,
  testId,
  onFocus,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  testId: string;
  onFocus?: () => void;
}) {
  return (
    <label className="flex h-11 items-center gap-2 rounded-[12px] bg-[rgb(255_255_255/0.2)] px-3 text-[#fff] backdrop-blur-xl">
      <Search size={18} className="shrink-0 text-[rgb(255_255_255/0.7)]" aria-hidden="true" />
      <input
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onFocus={onFocus}
        placeholder={placeholder}
        aria-label={placeholder}
        enterKeyHint="search"
        data-testid={testId}
        className="min-w-0 flex-1 bg-transparent text-[17px] outline-none placeholder:text-[rgb(255_255_255/0.7)]"
      />
    </label>
  );
}

/** Résultats Spotlight sur verre, groupés comme iOS (Applications, Projets, Articles…). */
function Results({ results }: { results: SpotlightResult[] }) {
  if (results.length === 0) {
    return (
      <p className="mt-10 text-center text-[17px] text-[rgb(255_255_255/0.8)]" data-testid="mobile-spotlight-empty">
        Aucun résultat
      </p>
    );
  }
  const groups = [...new Set(results.map((r) => r.group))];
  return (
    <div data-testid="mobile-spotlight-results">
      {groups.map((group) => (
        <section key={group} className="mb-5">
          <h2 className="mb-1.5 px-1 text-[15px] font-semibold text-[#fff]">{group}</h2>
          <ul className="overflow-hidden rounded-[14px] bg-[rgb(30_30_30/0.55)] backdrop-blur-xl" role="list">
            {results
              .filter((r) => r.group === group)
              .map((result) => (
                <li key={result.id} className="group/row">
                  <button
                    type="button"
                    onClick={result.run}
                    data-testid="mobile-spotlight-result"
                    className="flex min-h-[52px] w-full items-center gap-3 px-3 text-left text-[#fff] outline-none active:bg-[rgb(255_255_255/0.1)] focus-visible:bg-[rgb(255_255_255/0.12)]"
                  >
                    <span className="grid h-8 w-8 shrink-0 place-items-center">{result.icon}</span>
                    <span className="min-w-0 flex-1 border-b border-[rgb(255_255_255/0.12)] py-2 group-last/row:border-b-0">
                      <span className="block truncate text-[16px]">{result.title}</span>
                      {result.subtitle && (
                        <span className="block truncate text-[13px] text-[rgb(255_255_255/0.6)]">
                          {result.subtitle}
                        </span>
                      )}
                    </span>
                  </button>
                </li>
              ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

/**
 * Page de gauche (v1.12) : recherche Spotlight (apps + contenus : projets, articles, liens, CV) et widgets,
 * comme la vue « Aujourd'hui » d'iOS. Un toucher sur un résultat ouvre l'app (ou le contenu) en plein écran.
 */
export const SpotlightPage = memo(function SpotlightPage({ layout }: { layout: HomeLayout }) {
  const [query, setQuery] = useState("");
  const open = useWindowsStore((s) => s.open);
  const recents = useLaunchStore((s) => s.recents);
  const results = useSpotlightResults(query, open);
  const suggestions = (recents.length ? recents : DEFAULT_SUGGESTIONS).slice(0, 4).map((id) => getApp(id));
  const searching = query.trim().length > 0;

  return (
    <div className="flex h-full flex-col overflow-y-auto overscroll-contain px-[max(16px,env(safe-area-inset-left))] pt-2 pb-6">
      <GlassSearch value={query} onChange={setQuery} placeholder="Rechercher" testId="mobile-spotlight-input" />
      <div className="mt-5">
        {searching ? (
          <Results results={results} />
        ) : (
          <>
            <section
              className="mb-5 rounded-[22px] bg-[rgb(30_30_30/0.45)] p-3 backdrop-blur-xl"
              aria-label="Suggestions"
            >
              <h2 className="mb-2 px-1 text-[13px] font-semibold text-[rgb(255_255_255/0.7)] uppercase">Suggestions</h2>
              <div className="grid grid-cols-4 gap-2" data-testid="mobile-spotlight-suggestions">
                {suggestions.map((app) => (
                  <div key={app.id} className="flex justify-center">
                    <HomeIcon app={app} size={Math.min(layout.icon, 56)} testId={`mobile-spotlight-app-${app.id}`} />
                  </div>
                ))}
              </div>
            </section>
            <div className={cn("grid gap-4", layout.form === "tablet" ? "grid-cols-3" : "grid-cols-2")}>
              <div className="aspect-square">
                <HomeWidget id="calendar" eager={false} />
              </div>
              <div className="aspect-square">
                <HomeWidget id="links" eager={false} />
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
});

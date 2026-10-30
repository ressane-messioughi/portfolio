import { useEffect, useRef, useState } from "react";
import { m } from "framer-motion";
import { useMotionPreset } from "@/animations";
import { cn } from "@/components/ui";
import { useFocusTrap } from "@/hooks/useFocusTrap";
import { useUiStore } from "@/store/ui";
import { useWindowsStore } from "@/store/windows";
import { SearchGlyph } from "./MenuBar/StatusIcons";
import { useColorScheme } from "@/store/theme";
import { HintSpot } from "./hints/HintSpot";
import { useSpotlightResults, type SpotlightResult } from "./spotlightSearch";

export default function SpotlightPanel() {
  const scheme = useColorScheme();
  const close = useUiStore((s) => s.closePanel);
  const open = useWindowsStore((s) => s.open);
  const preset = useMotionPreset("modal");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  useFocusTrap(panelRef, { onEscape: close, initialFocus: inputRef });

  const results = useSpotlightResults(query, open);
  const current = Math.min(selected, Math.max(0, results.length - 1));

  useEffect(() => {
    listRef.current?.querySelector(`[data-index="${current}"]`)?.scrollIntoView({ block: "nearest" });
  }, [current]);

  const run = (result: SpotlightResult | undefined) => {
    if (!result) return;
    close();
    result.run();
  };

  return (
    <m.div
      {...preset}
      ref={panelRef}
      role="dialog"
      aria-modal="true"
      aria-label="Recherche Spotlight"
      data-testid="spotlight"
      data-theme={scheme}
      data-panel=""
      className="glass-strong fixed top-[20vh] left-1/2 z-[9000] w-[min(680px,calc(100vw-32px))] -translate-x-1/2 overflow-hidden rounded-[22px] shadow-menu"
    >
      <div className="flex h-[54px] items-center gap-3 px-4">
        <span className="text-white/55">
          <SearchGlyph size={20} />
        </span>
        <input
          ref={inputRef}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setSelected(0);
          }}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown" || event.key === "ArrowUp") {
              event.preventDefault();
              const delta = event.key === "ArrowDown" ? 1 : -1;
              setSelected((results.length + current + delta) % Math.max(1, results.length));
            } else if (event.key === "Enter") {
              event.preventDefault();
              run(results[current]);
            }
          }}
          placeholder="Recherche Spotlight"
          aria-label="Rechercher une app, un projet ou un article"
          aria-controls="spotlight-results"
          aria-activedescendant={results[current] ? `spotlight-${results[current].id}` : undefined}
          data-testid="spotlight-input"
          className="h-full flex-1 bg-transparent text-[21px] font-light text-white placeholder:text-white/35 focus:outline-none focus-visible:outline-none"
        />
      </div>
      {results.length > 0 ? (
        <ul
          ref={listRef}
          id="spotlight-results"
          role="listbox"
          aria-label="Résultats"
          className="max-h-[min(420px,50vh)] overflow-y-auto border-t border-white/10 p-1.5"
        >
          {results.map((result, index) => {
            const header = index === 0 || results[index - 1].group !== result.group;
            const active = index === current;
            return (
              <li key={result.id} role="presentation">
                {header && <p className="px-3 pt-2 pb-1 text-[11.5px] font-semibold text-white/60">{result.group}</p>}
                <div
                  id={`spotlight-${result.id}`}
                  role="option"
                  aria-selected={active}
                  data-index={index}
                  data-testid={`spotlight-result-${result.id}`}
                  onPointerMove={() => setSelected(index)}
                  onClick={() => run(result)}
                  className={cn(
                    "flex h-[42px] items-center gap-3 rounded-[8px] px-3",
                    active ? "bg-mac-accent text-white" : "text-white/90",
                  )}
                >
                  <span className="grid h-7 w-7 shrink-0 place-items-center">{result.icon}</span>
                  <span className="min-w-0 flex-1 truncate text-[14px]">{result.title}</span>
                  {result.subtitle && (
                    <span
                      className={cn("max-w-[45%] truncate text-[12.5px]", active ? "text-white/80" : "text-white/60")}
                    >
                      {result.subtitle}
                    </span>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="border-t border-white/10 px-5 py-4 text-[13px] text-white/60" data-testid="spotlight-empty">
          Aucun résultat pour « {query} »
        </p>
      )}
      <HintSpot location="spotlight" placement="down" className="absolute top-3.5 right-3.5" />
    </m.div>
  );
}

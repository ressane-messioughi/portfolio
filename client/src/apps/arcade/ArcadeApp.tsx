import { games } from "../games";
import { useWindowsStore } from "@/store/windows";

const HINTS: Record<string, string> = {
  snake: "Flèches, ZQSD ou glisser · Espace = pause",
  chess: "Clic ou flèches + Entrée · contre l'ordinateur",
  tetris: "← → déplacer · ↑ tourner · Espace = chute",
};

/** Dossier « Jeux » façon Finder (présentation par icônes) : un double-clic ou Entrée lance le jeu. */
export default function ArcadeApp() {
  const open = useWindowsStore((s) => s.open);
  return (
    <div className="h-full overflow-y-auto bg-mac-window p-6" data-testid="arcade-app">
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-5">
        {games.map((game) => (
          <li key={game.id}>
            <button
              type="button"
              onClick={() => open(game.id)}
              data-testid={`arcade-${game.id}`}
              className="group flex w-full flex-col items-center gap-2 rounded-[10px] p-3 text-center outline-none hover:bg-white/[0.06] focus-visible:ring-2 focus-visible:ring-mac-blue/70"
            >
              <img
                src={game.icon}
                alt=""
                className="h-20 w-20 drop-shadow-[0_4px_8px_rgb(0_0_0/0.35)]"
                draggable={false}
              />
              <span className="text-[13px] font-medium text-white">{game.title}</span>
              <span className="text-[11px] leading-snug text-white/70">{HINTS[game.id]}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

import { useEffect, useEffectEvent, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Chess, type Color, type PieceSymbol, type Square } from "chess.js";
import { RotateCcw, Undo2 } from "lucide-react";
import type { AppProps } from "@/apps/types";
import { Button, SegmentedControl } from "@/components/ui";
import { usePrefersReducedMotion } from "@/hooks/usePrefersReducedMotion";
import { GameOverlay, GameToolbar, LiveRegion, ToolbarButton } from "../shared/GameUi";
import { useAutoPause } from "../shared/useAutoPause";
import { useBestScore } from "../shared/useBestScore";
import { findBestMove, type AiMove } from "./ai";
import type { AiRequest, AiResponse } from "./ai.worker";

const FILES = "abcdefgh";
/** Glyphes pleins (+ sélecteur de variante texte) : la couleur de la pièce vient du CSS. */
const GLYPHS: Record<PieceSymbol, string> = {
  k: "♚︎",
  q: "♛︎",
  r: "♜︎",
  b: "♝︎",
  n: "♞︎",
  p: "♟︎",
};
const NAMES: Record<PieceSymbol, string> = { k: "roi", q: "dame", r: "tour", b: "fou", n: "cavalier", p: "pion" };
const PROMOTIONS: PieceSymbol[] = ["q", "r", "b", "n"];

type Level = "2" | "3";
type Outcome = { winner: Color | null; reason: string } | null;

function squareAt(row: number, col: number, player: Color): Square {
  const file = player === "w" ? col : 7 - col;
  const rank = player === "w" ? 8 - row : row + 1;
  return `${FILES[file]}${rank}` as Square;
}

function positionOf(square: Square, player: Color): { row: number; col: number } {
  const file = FILES.indexOf(square[0]!);
  const rank = Number(square[1]);
  return player === "w" ? { row: 8 - rank, col: file } : { row: rank - 1, col: 7 - file };
}

function outcomeOf(game: Chess): Outcome {
  if (game.isCheckmate()) return { winner: game.turn() === "w" ? "b" : "w", reason: "Échec et mat" };
  if (game.isStalemate()) return { winner: null, reason: "Pat" };
  if (game.isInsufficientMaterial()) return { winner: null, reason: "Matériel insuffisant" };
  if (game.isThreefoldRepetition()) return { winner: null, reason: "Triple répétition" };
  if (game.isDraw()) return { winner: null, reason: "Règle des 50 coups" };
  return null;
}

function formatClock(ms: number): string {
  const total = Math.floor(ms / 1000);
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

export default function ChessApp({ windowId }: AppProps) {
  const [game] = useState(() => new Chess());
  const workerRef = useRef<Worker | null>(null);
  const requestRef = useRef(0);
  const boardRef = useRef<HTMLDivElement>(null);
  const areaRef = useRef<HTMLDivElement>(null);
  const [fen, setFen] = useState(() => game.fen());
  const [history, setHistory] = useState<string[]>([]);
  const [lastMove, setLastMove] = useState<{ from: Square; to: Square } | null>(null);
  const [selected, setSelected] = useState<Square | null>(null);
  const [cursor, setCursor] = useState<Square>("e2");
  const [player, setPlayer] = useState<Color>("w");
  const [level, setLevel] = useState<Level>("2");
  const [thinking, setThinking] = useState(false);
  const [promotion, setPromotion] = useState<{ from: Square; to: Square } | null>(null);
  const [outcome, setOutcome] = useState<Outcome>(null);
  const [paused, setPaused] = useState(false);
  const [clocks, setClocks] = useState({ w: 0, b: 0 });
  const [boardSize, setBoardSize] = useState(400);
  const [announcement, setAnnouncement] = useState("");
  const [wins, submitWins] = useBestScore("chess-wins");
  const reduced = usePrefersReducedMotion();

  const view = useMemo(() => new Chess(fen), [fen]);
  const board = useMemo(() => view.board(), [view]);
  const targets = useMemo(
    () => (selected ? new Set(view.moves({ square: selected, verbose: true }).map((m) => m.to)) : new Set<string>()),
    [view, selected],
  );
  const turn = view.turn();
  const inCheck = view.inCheck();
  const started = history.length > 0;
  const playerTurn = turn === player && !outcome && !thinking;

  useEffect(() => {
    const area = areaRef.current;
    if (!area) return;
    const observer = new ResizeObserver(([entry]) => {
      if (!entry) return;
      const { width, height } = entry.contentRect;
      setBoardSize(Math.max(200, Math.floor(Math.min(width, height) / 8) * 8));
    });
    observer.observe(area);
    return () => observer.disconnect();
  }, []);

  // Pendule : le temps du camp au trait s'écoule tant que la partie est en cours et non en pause.
  useEffect(() => {
    if (!started || outcome || paused) return;
    const side = turn;
    const id = window.setInterval(() => setClocks((c) => ({ ...c, [side]: c[side] + 1000 })), 1000);
    return () => window.clearInterval(id);
  }, [started, outcome, paused, turn]);

  useAutoPause(windowId, () => {
    if (started && !outcome && !paused) {
      setPaused(true);
      setAnnouncement("Partie en pause.");
    }
  });

  function requestAi(fenToPlay: string) {
    const id = ++requestRef.current;
    setThinking(true);
    const request: AiRequest = { id, fen: fenToPlay, maxDepth: Number(level) };
    if (workerRef.current) {
      workerRef.current.postMessage(request);
      return;
    }
    // Repli sans Worker : calcul différé pour laisser l'interface se peindre d'abord.
    window.setTimeout(() => {
      if (id !== requestRef.current) return;
      setThinking(false);
      const move = findBestMove(fenToPlay, { maxDepth: Number(level), timeLimitMs: 1200 });
      if (move) applyMove(move, false);
    }, 30);
  }

  function sync() {
    setFen(game.fen());
    setHistory(game.history());
    const last = game.history({ verbose: true }).at(-1);
    setLastMove(last ? { from: last.from, to: last.to } : null);
    setSelected(null);
  }

  function finish(result: NonNullable<Outcome>) {
    setOutcome(result);
    if (result.winner === player) {
      submitWins(wins + 1);
      setAnnouncement(`${result.reason}. Vous avez gagné !`);
    } else if (result.winner) {
      setAnnouncement(`${result.reason}. L'ordinateur gagne.`);
    } else {
      setAnnouncement(`${result.reason}. Partie nulle.`);
    }
  }

  function applyMove(move: Pick<AiMove, "from" | "to" | "promotion">, byPlayer: boolean) {
    let san: string;
    try {
      san = game.move({ from: move.from, to: move.to, promotion: move.promotion }).san;
    } catch {
      return;
    }
    sync();
    const result = outcomeOf(game);
    if (result) {
      finish(result);
      return;
    }
    const who = byPlayer ? "Vous jouez" : "L'ordinateur joue";
    setAnnouncement(`${who} ${san}.${game.inCheck() ? " Échec !" : ""}`);
    if (byPlayer) requestAi(game.fen());
  }

  function newGame(color: Color = player, nextLevel: Level = level) {
    requestRef.current++;
    game.reset();
    setPlayer(color);
    setLevel(nextLevel);
    setThinking(false);
    setPromotion(null);
    setOutcome(null);
    setPaused(false);
    setClocks({ w: 0, b: 0 });
    setCursor(color === "w" ? "e2" : "e7");
    sync();
    setAnnouncement(`Nouvelle partie. Vous jouez les ${color === "w" ? "blancs" : "noirs"}.`);
    if (color === "b") {
      // L'ordinateur ouvre la partie ; le niveau choisi n'est pas encore dans l'état React.
      const id = ++requestRef.current;
      setThinking(true);
      const request: AiRequest = { id, fen: game.fen(), maxDepth: Number(nextLevel) };
      if (workerRef.current) workerRef.current.postMessage(request);
      else requestAi(game.fen());
    }
    boardRef.current?.focus({ preventScroll: true });
  }

  function undo() {
    requestRef.current++;
    setThinking(false);
    setPromotion(null);
    if (game.history().length === 0) return;
    game.undo();
    if (game.turn() !== player) game.undo();
    setOutcome(null);
    sync();
    setAnnouncement("Coup annulé.");
    if (game.turn() !== player) requestAi(game.fen());
  }

  function activate(square: Square) {
    if (!playerTurn || paused || promotion) return;
    if (selected && targets.has(square)) {
      const piece = view.get(selected);
      const promoting = piece?.type === "p" && (square[1] === "8" || square[1] === "1");
      if (promoting) {
        setPromotion({ from: selected, to: square });
        setAnnouncement("Choisissez la pièce de promotion.");
      } else {
        applyMove({ from: selected, to: square }, true);
      }
      return;
    }
    const piece = view.get(square);
    if (piece && piece.color === player && square !== selected) {
      setSelected(square);
      const count = view.moves({ square, verbose: true }).length;
      setAnnouncement(
        `${NAMES[piece.type]} ${square} sélectionné, ${count} coup${count > 1 ? "s" : ""} possible${count > 1 ? "s" : ""}.`,
      );
    } else {
      setSelected(null);
    }
  }

  function promote(piece: PieceSymbol) {
    if (!promotion) return;
    setPromotion(null);
    applyMove({ ...promotion, promotion: piece }, true);
    boardRef.current?.focus({ preventScroll: true });
  }

  const applyAiMove = useEffectEvent((response: AiResponse) => {
    if (response.id !== requestRef.current) return;
    setThinking(false);
    if (response.move) applyMove(response.move, false);
  });

  // L'IA tourne dans un Web Worker pour ne jamais figer l'interface.
  useEffect(() => {
    let worker: Worker | null = null;
    try {
      worker = new Worker(new URL("./ai.worker.ts", import.meta.url), { type: "module" });
      worker.onmessage = (event: MessageEvent<AiResponse>) => applyAiMove(event.data);
      workerRef.current = worker;
    } catch {
      workerRef.current = null;
    }
    return () => {
      worker?.terminate();
      workerRef.current = null;
    };
  }, []);

  const onBoardKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.metaKey || event.ctrlKey || event.altKey || promotion) return;
    const { row, col } = positionOf(cursor, player);
    const moves: Record<string, [number, number]> = {
      ArrowUp: [-1, 0],
      ArrowDown: [1, 0],
      ArrowLeft: [0, -1],
      ArrowRight: [0, 1],
    };
    const delta = moves[event.key];
    if (delta) {
      event.preventDefault();
      const next = squareAt(Math.min(7, Math.max(0, row + delta[0])), Math.min(7, Math.max(0, col + delta[1])), player);
      setCursor(next);
      const piece = view.get(next);
      setAnnouncement(`${next}${piece ? `, ${NAMES[piece.type]} ${piece.color === "w" ? "blanc" : "noir"}` : ""}`);
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      activate(cursor);
    } else if (event.key === "Escape") {
      setSelected(null);
    }
  };

  const statusText = outcome
    ? outcome.winner
      ? `${outcome.reason} — ${outcome.winner === player ? "vous avez gagné !" : "l'ordinateur gagne."}`
      : `${outcome.reason} — partie nulle.`
    : thinking
      ? "L'ordinateur réfléchit…"
      : inCheck && turn === player
        ? "Échec ! À vous de jouer."
        : turn === player
          ? "À vous de jouer."
          : "Au tour de l'ordinateur.";

  const square = boardSize / 8;
  const movePairs: [string, string | undefined][] = [];
  for (let i = 0; i < history.length; i += 2) movePairs.push([history[i]!, history[i + 1]]);

  return (
    <div className="@container flex h-full flex-col bg-mac-window select-none" data-testid="game-chess">
      <GameToolbar
        stats={[
          { label: "Victoires", value: wins, testId: "chess-score" },
          { label: "Coups", value: Math.ceil(history.length / 2), testId: "chess-moves" },
        ]}
      >
        <ToolbarButton label="Annuler le coup" onClick={undo} testId="chess-undo" disabled={!started}>
          <Undo2 size={13} />
        </ToolbarButton>
        <ToolbarButton label="Nouvelle partie" onClick={() => newGame()} testId="chess-new">
          <RotateCcw size={13} />
        </ToolbarButton>
      </GameToolbar>

      <div className="flex min-h-0 flex-1 flex-col gap-3 p-3 @min-[620px]:flex-row">
        <div ref={areaRef} className="flex min-h-[200px] min-w-0 flex-1 items-center justify-center">
          <div className="relative" style={{ width: boardSize, height: boardSize }}>
            <div
              ref={boardRef}
              role="grid"
              tabIndex={0}
              aria-label={`Échiquier. Vous jouez les ${player === "w" ? "blancs" : "noirs"}. Flèches pour se déplacer, Entrée pour choisir puis poser.`}
              onKeyDown={onBoardKeyDown}
              className="group grid h-full w-full grid-cols-8 grid-rows-8 overflow-hidden rounded-[6px] shadow-[0_8px_24px_-8px_rgb(0_0_0/0.5),0_0_0_0.5px_var(--color-mac-hairline)] outline-none focus-visible:ring-2 focus-visible:ring-mac-blue focus-visible:ring-offset-2 focus-visible:ring-offset-mac-window"
              data-testid="chess-board"
              data-fen={fen}
              data-turn={turn}
              data-thinking={thinking}
            >
              {Array.from({ length: 8 }, (_, row) => (
                <div role="row" key={row} className="contents">
                  {Array.from({ length: 8 }, (__, col) => {
                    const sq = squareAt(row, col, player);
                    const fileIndex = FILES.indexOf(sq[0]!);
                    const rankIndex = Number(sq[1]) - 1;
                    const piece = board[7 - rankIndex]![fileIndex];
                    const light = (fileIndex + rankIndex) % 2 === 1;
                    const isTarget = targets.has(sq);
                    const isLast = lastMove?.from === sq || lastMove?.to === sq;
                    const isCheckedKing = inCheck && piece?.type === "k" && piece.color === turn;
                    return (
                      <div
                        role="gridcell"
                        key={sq}
                        aria-label={`${sq}${piece ? `, ${NAMES[piece.type]} ${piece.color === "w" ? "blanc" : "noir"}` : ""}`}
                        aria-selected={selected === sq}
                        data-testid={`chess-square-${sq}`}
                        data-target={isTarget || undefined}
                        onClick={() => {
                          setCursor(sq);
                          activate(sq);
                        }}
                        className="relative flex items-center justify-center"
                        style={{
                          background: light ? "#ecdab9" : "#ae8a68",
                          cursor: playerTurn ? "pointer" : "default",
                        }}
                      >
                        {isLast && <span className="absolute inset-0 bg-[#f6eb72]/45" />}
                        {selected === sq && <span className="absolute inset-0 bg-[#4f9cff]/45" />}
                        {isCheckedKing && (
                          <span className="absolute inset-0 bg-[radial-gradient(circle,rgb(255_59_48/0.85)_0%,rgb(255_59_48/0.35)_45%,transparent_72%)]" />
                        )}
                        {cursor === sq && (
                          <span className="pointer-events-none absolute inset-[2px] hidden rounded-[3px] ring-2 ring-[#0a84ff] group-focus-visible:block" />
                        )}
                        {col === 0 && (
                          <span
                            className="absolute top-0.5 left-1 text-[10px] font-semibold"
                            style={{ color: light ? "#ae8a68" : "#ecdab9" }}
                          >
                            {sq[1]}
                          </span>
                        )}
                        {row === 7 && (
                          <span
                            className="absolute right-1 bottom-0 text-[10px] font-semibold"
                            style={{ color: light ? "#ae8a68" : "#ecdab9" }}
                          >
                            {sq[0]}
                          </span>
                        )}
                        {piece && (
                          <span
                            aria-hidden
                            className="relative leading-none"
                            style={{
                              fontSize: square * 0.78,
                              fontFamily:
                                '"Apple Symbols", "Segoe UI Symbol", "Noto Sans Symbols 2", "DejaVu Sans", serif',
                              color: piece.color === "w" ? "#fdfdfd" : "#1d1d1f",
                              textShadow:
                                piece.color === "w"
                                  ? "0 0 1px #000, 0 0 1px #000, 0 1px 2px rgb(0 0 0 / 0.45)"
                                  : "0 0 1px rgb(255 255 255 / 0.35), 0 1px 2px rgb(0 0 0 / 0.35)",
                              transition: reduced ? undefined : "transform 120ms ease-out",
                              transform: selected === sq && !reduced ? "scale(1.08)" : undefined,
                            }}
                          >
                            {GLYPHS[piece.type]}
                          </span>
                        )}
                        {isTarget && (
                          <span
                            className={
                              piece
                                ? "absolute inset-[3px] rounded-full ring-[3px] ring-black/30"
                                : "absolute h-[28%] w-[28%] rounded-full bg-black/25"
                            }
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>

            {promotion && (
              <div
                className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-black/55 backdrop-blur-[2px]"
                role="dialog"
                aria-label="Promotion du pion"
                data-testid="chess-promotion"
                onKeyDown={(event) => {
                  if (event.key === "Escape") {
                    setPromotion(null);
                    boardRef.current?.focus({ preventScroll: true });
                  }
                }}
              >
                <p className="text-[15px] font-semibold text-[#fff]">Promouvoir en…</p>
                <div className="flex gap-2">
                  {PROMOTIONS.map((p, index) => (
                    <button
                      key={p}
                      type="button"
                      autoFocus={index === 0}
                      aria-label={NAMES[p]}
                      data-testid={`chess-promote-${p}`}
                      onClick={() => promote(p)}
                      className="flex h-14 w-14 items-center justify-center rounded-[10px] bg-[#ecdab9] text-[38px] leading-none shadow-md outline-none hover:brightness-105 focus-visible:ring-2 focus-visible:ring-[#0a84ff]"
                      style={{
                        color: player === "w" ? "#fdfdfd" : "#1d1d1f",
                        textShadow: "0 0 1px #000, 0 0 1px #000",
                      }}
                    >
                      {GLYPHS[p]}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {paused && (
              <GameOverlay
                title="Pause"
                subtitle="La pendule est arrêtée."
                actionLabel="Reprendre"
                onAction={() => {
                  setPaused(false);
                  setAnnouncement("Reprise de la partie.");
                  boardRef.current?.focus({ preventScroll: true });
                }}
                testId="chess-overlay"
              />
            )}
          </div>
        </div>

        <aside className="flex shrink-0 flex-col gap-3 @min-[620px]:w-[210px]">
          <p
            className={`rounded-[8px] px-3 py-2 text-[13px] font-medium ${
              outcome
                ? "bg-mac-blue/20 text-white"
                : inCheck
                  ? "bg-[#ff453a]/20 text-white"
                  : "bg-white/[0.05] text-white/80"
            }`}
            data-testid="chess-status"
            data-outcome={outcome ? (outcome.winner ?? "draw") : undefined}
          >
            {statusText}
          </p>

          <div className="grid grid-cols-2 gap-2 text-[12px]">
            {(["w", "b"] as Color[]).map((side) => (
              <div
                key={side}
                className={`rounded-[8px] px-2.5 py-1.5 hairline ${turn === side && !outcome ? "bg-white/[0.09]" : "bg-white/[0.03]"}`}
              >
                <p className="text-white/50">
                  {side === "w" ? "Blancs" : "Noirs"} {side === player ? "(vous)" : "(IA)"}
                </p>
                <p className="font-mono text-[14px] font-semibold text-white tabular-nums">
                  {formatClock(clocks[side])}
                </p>
              </div>
            ))}
          </div>

          <div className="flex flex-col gap-1.5">
            <span className="text-[11px] font-medium tracking-wide text-white/50 uppercase">Couleur</span>
            <SegmentedControl<Color>
              label="Couleur jouée"
              value={player}
              onChange={(color) => newGame(color)}
              options={[
                { value: "w", label: "Blancs", testId: "chess-color-w" },
                { value: "b", label: "Noirs", testId: "chess-color-b" },
              ]}
            />
            <span className="mt-1 text-[11px] font-medium tracking-wide text-white/50 uppercase">Niveau</span>
            <SegmentedControl<Level>
              label="Niveau de l'ordinateur"
              value={level}
              onChange={(next) => newGame(player, next)}
              options={[
                { value: "2", label: "Normal", testId: "chess-level-2" },
                { value: "3", label: "Difficile", testId: "chess-level-3" },
              ]}
            />
          </div>

          <ol
            className="hidden min-h-0 flex-1 overflow-y-auto rounded-[8px] bg-white/[0.03] p-2 font-mono text-[12px] hairline @min-[620px]:block"
            aria-label="Historique des coups"
            data-testid="chess-history"
          >
            {movePairs.length === 0 && <li className="text-white/40">Aucun coup joué.</li>}
            {movePairs.map(([white, black], index) => (
              <li key={index} className="grid grid-cols-[2rem_1fr_1fr] text-white/80">
                <span className="text-white/40">{index + 1}.</span>
                <span>{white}</span>
                <span>{black ?? ""}</span>
              </li>
            ))}
          </ol>

          {outcome && (
            <Button variant="primary" onClick={() => newGame()} data-testid="chess-replay">
              Rejouer
            </Button>
          )}
        </aside>
      </div>
      <LiveRegion message={announcement} />
    </div>
  );
}

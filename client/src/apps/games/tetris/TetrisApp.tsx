import { useEffect, useEffectEvent, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { ArrowDown, ArrowLeft, ArrowRight, ChevronsDown, Pause, Play, RotateCcw, RotateCw } from "lucide-react";
import type { AppProps } from "@/apps/types";
import { usePrefersReducedMotion } from "@/hooks/usePrefersReducedMotion";
import { cssColor, roundRect, setupCanvas } from "../shared/canvas";
import { GameOverlay, GameToolbar, LiveRegion, ToolbarButton } from "../shared/GameUi";
import { useAutoPause } from "../shared/useAutoPause";
import { useBestScore } from "../shared/useBestScore";
import {
  COLS,
  ROWS,
  createTetris,
  dropInterval,
  ghostY,
  hardDrop,
  move,
  pieceCells,
  previewCells,
  rotate,
  softDrop,
  tick,
  type PieceType,
  type TetrisState,
} from "./logic";

type Status = "ready" | "playing" | "paused" | "over";
type Stats = { score: number; lines: number; level: number; next: PieceType };

/** Couleurs système macOS, une par tétrimino (index = valeur de case - 1). */
const COLORS = ["#64d2ff", "#ffd60a", "#bf5af2", "#30d158", "#ff453a", "#0a84ff", "#ff9f0a"];
const TYPE_INDEX: Record<PieceType, number> = { I: 0, O: 1, T: 2, S: 3, Z: 4, J: 5, L: 6 };
const SIDE_PANEL = 132;

function block(ctx: CanvasRenderingContext2D, x: number, y: number, cell: number, color: string, alpha = 1): void {
  const gap = Math.max(1, cell * 0.06);
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  roundRect(ctx, x + gap, y + gap, cell - gap * 2, cell - gap * 2, cell * 0.18);
  ctx.fillStyle = "rgb(255 255 255 / 0.22)";
  ctx.fillRect(x + gap * 2, y + gap * 2, cell - gap * 4, Math.max(1, cell * 0.12));
  ctx.globalAlpha = 1;
}

function paintBoard(canvas: HTMLCanvasElement, state: TetrisState, cell: number, flash: number, showPiece: boolean) {
  // Attributs de test, posés directement sur le DOM à chaque image (sans rendu React supplémentaire).
  canvas.dataset.piece = state.piece.type;
  canvas.dataset.rotation = String(state.piece.rot);
  canvas.dataset.x = String(state.piece.x);
  canvas.dataset.y = String(state.piece.y);
  const ctx = setupCanvas(canvas, cell * COLS, cell * ROWS);
  if (!ctx) return;
  ctx.fillStyle = cssColor(canvas, "--color-mac-canvas", "#262626");
  ctx.fillRect(0, 0, cell * COLS, cell * ROWS);
  ctx.strokeStyle = cssColor(canvas, "--color-mac-separator", "rgb(255 255 255 / 0.09)");
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = 1; x < COLS; x++) {
    ctx.moveTo(x * cell + 0.5, 0);
    ctx.lineTo(x * cell + 0.5, cell * ROWS);
  }
  for (let y = 1; y < ROWS; y++) {
    ctx.moveTo(0, y * cell + 0.5);
    ctx.lineTo(cell * COLS, y * cell + 0.5);
  }
  ctx.stroke();
  state.board.forEach((row, y) =>
    row.forEach((value, x) => value && block(ctx, x * cell, y * cell, cell, COLORS[value - 1]!)),
  );
  if (showPiece && !state.over) {
    const color = COLORS[TYPE_INDEX[state.piece.type]]!;
    const ghost = { ...state.piece, y: ghostY(state) };
    for (const [x, y] of pieceCells(ghost)) if (y >= 0) block(ctx, x * cell, y * cell, cell, color, 0.22);
    for (const [x, y] of pieceCells(state.piece)) if (y >= 0) block(ctx, x * cell, y * cell, cell, color);
  }
  if (flash > 0) {
    ctx.fillStyle = `rgb(255 255 255 / ${0.35 * flash})`;
    ctx.fillRect(0, 0, cell * COLS, cell * ROWS);
  }
}

function paintPreview(canvas: HTMLCanvasElement, type: PieceType): void {
  const cell = 18;
  const size = cell * 4;
  const ctx = setupCanvas(canvas, size, size);
  if (!ctx) return;
  ctx.clearRect(0, 0, size, size);
  const cells = previewCells(type);
  const xs = cells.map(([x]) => x);
  const ys = cells.map(([, y]) => y);
  const w = Math.max(...xs) - Math.min(...xs) + 1;
  const h = Math.max(...ys) - Math.min(...ys) + 1;
  const ox = (size - w * cell) / 2 - Math.min(...xs) * cell;
  const oy = (size - h * cell) / 2 - Math.min(...ys) * cell;
  for (const [x, y] of cells) block(ctx, ox + x * cell, oy + y * cell, cell, COLORS[TYPE_INDEX[type]]!);
}

const KEY_HELP: [string, string][] = [
  ["← →  Q D", "Déplacer"],
  ["↑  Z X", "Tourner"],
  ["C", "Tourner (inverse)"],
  ["↓  S", "Chute douce"],
  ["Espace", "Chute directe"],
  ["P  Échap", "Pause"],
];

export default function TetrisApp({ windowId }: AppProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const areaRef = useRef<HTMLDivElement>(null);
  const boardRef = useRef<HTMLCanvasElement>(null);
  const previewRef = useRef<HTMLCanvasElement>(null);
  const stateRef = useRef<TetrisState | null>(null);
  const flashUntilRef = useRef(0);
  const [status, setStatus] = useState<Status>("ready");
  const [stats, setStats] = useState<Stats>({ score: 0, lines: 0, level: 1, next: "T" });
  const [cell, setCell] = useState(24);
  const [announcement, setAnnouncement] = useState("");
  const [record, setRecord] = useState(false);
  const [best, submitBest] = useBestScore("tetris");
  const reduced = usePrefersReducedMotion();

  const draw = (now: number) => {
    const canvas = boardRef.current;
    const state = stateRef.current ?? createTetris();
    stateRef.current = state;
    if (canvas) {
      const flash = reduced ? 0 : Math.max(0, (flashUntilRef.current - now) / 180);
      paintBoard(canvas, state, cell, flash, status !== "ready");
    }
    if (previewRef.current) paintPreview(previewRef.current, state.next);
  };

  const gameOver = (final: TetrisState) => {
    const isRecord = submitBest(final.score);
    setRecord(isRecord);
    setStatus("over");
    setAnnouncement(`Partie terminée. Score final : ${final.score}${isRecord ? ", nouveau record" : ""}.`);
  };

  /** Applique un nouvel état : synchronise les compteurs, annonce les lignes, détecte la fin de partie. */
  const commit = (next: TetrisState) => {
    const previous = stateRef.current;
    stateRef.current = next;
    if (next === previous) return;
    if (
      !previous ||
      next.score !== previous.score ||
      next.next !== previous.next ||
      next.level !== previous.level ||
      next.lines !== previous.lines
    ) {
      setStats({ score: next.score, lines: next.lines, level: next.level, next: next.next });
    }
    if (next.lastCleared > 0) {
      flashUntilRef.current = performance.now() + 180;
      const label = next.lastCleared === 1 ? "1 ligne" : `${next.lastCleared} lignes`;
      setAnnouncement(
        `${label} ! Score : ${next.score}${previous && next.level > previous.level ? `, niveau ${next.level}` : ""}.`,
      );
    }
    draw(performance.now());
    if (next.over) gameOver(next);
  };

  const repaint = useEffectEvent(() => draw(0));

  /** Une image de la boucle : applique la gravité si son délai est écoulé. Renvoie le temps restant accumulé. */
  const gravity = useEffectEvent((now: number, elapsed: number): number => {
    const state = stateRef.current;
    if (!state) return 0;
    const interval = dropInterval(state.level);
    if (elapsed < interval) {
      draw(now);
      return elapsed;
    }
    commit(tick(state));
    return Math.min(elapsed - interval, interval);
  });

  useEffect(() => {
    const area = areaRef.current;
    if (!area) return;
    const observer = new ResizeObserver(([entry]) => {
      if (!entry) return;
      const { width, height } = entry.contentRect;
      setCell(Math.max(10, Math.floor(Math.min(height / ROWS, (width - SIDE_PANEL - 16) / COLS))));
    });
    observer.observe(area);
    return () => observer.disconnect();
  }, []);

  // Gravité : la pièce descend toutes les `dropInterval(niveau)` ms.
  useEffect(() => {
    if (status !== "playing") {
      repaint();
      return;
    }
    let frame = 0;
    let last = performance.now();
    let elapsed = 0;
    const loop = (now: number) => {
      elapsed += now - last;
      last = now;
      elapsed = gravity(now, elapsed);
      if (stateRef.current?.over) return;
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, [status]);

  useEffect(() => {
    repaint();
  }, [cell]);

  useAutoPause(windowId, () => {
    if (status === "playing") {
      setStatus("paused");
      setAnnouncement("Jeu en pause.");
    }
  });

  const focusRoot = () => rootRef.current?.focus({ preventScroll: true });

  const start = () => {
    stateRef.current = null;
    const fresh = createTetris();
    commit(fresh);
    setStats({ score: 0, lines: 0, level: 1, next: fresh.next });
    setRecord(false);
    setStatus("playing");
    setAnnouncement("Nouvelle partie. Niveau 1.");
    focusRoot();
  };

  const togglePause = () => {
    if (status === "playing") {
      setStatus("paused");
      setAnnouncement("Jeu en pause.");
    } else if (status === "paused") {
      setStatus("playing");
      setAnnouncement("Reprise.");
      focusRoot();
    } else {
      start();
    }
  };

  const act = (action: (state: TetrisState) => TetrisState) => {
    if (status !== "playing" || !stateRef.current) return;
    commit(action(stateRef.current));
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const onButton = (event.target as HTMLElement).closest("button") !== null;
    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
    const actions: Record<string, () => void> = {
      ArrowLeft: () => act((s) => move(s, -1)),
      q: () => act((s) => move(s, -1)),
      ArrowRight: () => act((s) => move(s, 1)),
      d: () => act((s) => move(s, 1)),
      ArrowUp: () => act((s) => rotate(s, 1)),
      z: () => act((s) => rotate(s, 1)),
      x: () => act((s) => rotate(s, 1)),
      c: () => act((s) => rotate(s, -1)),
      ArrowDown: () => act(softDrop),
      s: () => act(softDrop),
      p: togglePause,
      Escape: () => status === "playing" && togglePause(),
    };
    // Touche maintenue : seuls les déplacements et la chute douce se répètent.
    if (event.repeat && !["ArrowLeft", "ArrowRight", "ArrowDown", "q", "d", "s"].includes(key)) {
      event.preventDefault();
      return;
    }
    if (key === " " && !onButton) {
      event.preventDefault();
      if (status === "playing") act(hardDrop);
      else togglePause();
      return;
    }
    const action = actions[key];
    if (action) {
      event.preventDefault();
      action();
    }
  };

  const touchButton = (label: string, icon: ReactNode, action: (state: TetrisState) => TetrisState) => (
    <button
      type="button"
      aria-label={label}
      title={label}
      onPointerDown={(event) => {
        event.preventDefault();
        act(action);
      }}
      className="flex h-9 w-11 items-center justify-center rounded-[8px] bg-white/[0.07] text-white/80 active:bg-white/15"
    >
      {icon}
    </button>
  );

  return (
    <div
      ref={rootRef}
      tabIndex={0}
      onKeyDown={onKeyDown}
      className="flex h-full flex-col bg-mac-window outline-none select-none"
      data-testid="game-tetris"
      aria-label="Tetris. Flèches pour déplacer et tourner, Espace pour la chute instantanée, P pour la pause."
    >
      <GameToolbar
        stats={[
          { label: "Score", value: stats.score, testId: "tetris-score" },
          { label: "Lignes", value: stats.lines, testId: "tetris-lines" },
          { label: "Niveau", value: stats.level, testId: "tetris-level" },
          { label: "Record", value: Math.max(best, stats.score), testId: "tetris-best" },
        ]}
      >
        <ToolbarButton
          label={status === "playing" ? "Pause (P)" : "Reprendre (P)"}
          onClick={togglePause}
          testId="tetris-pause"
          disabled={status === "ready" || status === "over"}
        >
          {status === "playing" ? <Pause size={13} /> : <Play size={13} />}
        </ToolbarButton>
        <ToolbarButton label="Nouvelle partie" onClick={start} testId="tetris-restart">
          <RotateCcw size={13} />
        </ToolbarButton>
      </GameToolbar>

      <div ref={areaRef} className="flex min-h-0 flex-1 items-start justify-center gap-4 p-3">
        <div className="relative overflow-hidden rounded-[8px] shadow-[0_0_0_0.5px_var(--color-mac-hairline)]">
          <canvas
            ref={boardRef}
            className="block"
            data-testid="tetris-board"
            data-status={status}
            role="img"
            aria-label={`Plateau de Tetris, score ${stats.score}, ${stats.lines} lignes`}
          />
          {status === "ready" && (
            <GameOverlay
              title="Tetris"
              subtitle="Complétez des lignes pour les effacer. Le rythme accélère toutes les 10 lignes."
              actionLabel="Jouer"
              onAction={start}
              testId="tetris-overlay"
            />
          )}
          {status === "paused" && (
            <GameOverlay
              title="Pause"
              subtitle="Appuyez sur P pour reprendre."
              actionLabel="Reprendre"
              onAction={togglePause}
              testId="tetris-overlay"
            />
          )}
          {status === "over" && (
            <GameOverlay
              title="Partie terminée"
              subtitle={`Score : ${stats.score} · ${stats.lines} lignes${record ? " — nouveau record !" : ""}`}
              actionLabel="Rejouer"
              onAction={start}
              armDelay={400}
              testId="tetris-overlay"
            />
          )}
        </div>

        <aside className="flex shrink-0 flex-col gap-3" style={{ width: SIDE_PANEL }}>
          <div className="rounded-[10px] bg-white/[0.05] p-2.5 hairline">
            <p className="text-[11px] font-medium tracking-wide text-white/50 uppercase">Suivante</p>
            <canvas ref={previewRef} className="mx-auto mt-1 block" data-testid="tetris-next" data-piece={stats.next} />
          </div>
          <dl className="hidden flex-col gap-1 text-[11.5px] sm:flex">
            {KEY_HELP.map(([keys, label]) => (
              <div key={label} className="flex justify-between gap-2">
                <dt className="font-mono text-white/70">{keys}</dt>
                <dd className="text-right text-white/45">{label}</dd>
              </div>
            ))}
          </dl>
          <div className="grid grid-cols-2 gap-1.5 [@media(pointer:fine)]:hidden">
            {touchButton("Gauche", <ArrowLeft size={16} />, (s) => move(s, -1))}
            {touchButton("Droite", <ArrowRight size={16} />, (s) => move(s, 1))}
            {touchButton("Tourner", <RotateCw size={16} />, (s) => rotate(s, 1))}
            {touchButton("Descendre", <ArrowDown size={16} />, softDrop)}
            {touchButton("Chute instantanée", <ChevronsDown size={16} />, hardDrop)}
          </div>
        </aside>
      </div>
      <LiveRegion message={announcement} />
    </div>
  );
}

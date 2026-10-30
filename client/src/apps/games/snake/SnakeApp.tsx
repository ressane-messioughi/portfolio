import { useEffect, useEffectEvent, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { Pause, Play, RotateCcw } from "lucide-react";
import type { AppProps } from "@/apps/types";
import { usePrefersReducedMotion } from "@/hooks/usePrefersReducedMotion";
import { cssColor, roundRect, setupCanvas } from "../shared/canvas";
import { GameOverlay, GameToolbar, LiveRegion, ToolbarButton } from "../shared/GameUi";
import { useAutoPause } from "../shared/useAutoPause";
import { useBestScore } from "../shared/useBestScore";
import { createSnake, step, stepInterval, turn, type Direction, type SnakeState } from "./logic";

const GRID = 20;

type Status = "ready" | "playing" | "paused" | "over";

const KEY_DIRECTIONS: Record<string, Direction> = {
  ArrowUp: "up",
  ArrowDown: "down",
  ArrowLeft: "left",
  ArrowRight: "right",
  z: "up",
  w: "up",
  s: "down",
  q: "left",
  a: "left",
  d: "right",
};

type Palette = { board: string; tile: string; body: string; head: string; food: string; eye: string };

function readPalette(element: Element): Palette {
  return {
    board: cssColor(element, "--color-mac-canvas", "#262626"),
    tile: cssColor(element, "--color-mac-control", "rgb(255 255 255 / 0.08)"),
    body: "#30c15a",
    head: "#1f9e45",
    food: "#ff453a",
    eye: "#0b2614",
  };
}

function paint(canvas: HTMLCanvasElement, state: SnakeState, cell: number, palette: Palette, pulse: number): void {
  // Attributs de test, posés directement sur le DOM à chaque image (sans rendu React supplémentaire).
  const headPoint = state.snake[0];
  canvas.dataset.head = headPoint ? `${headPoint.x},${headPoint.y}` : "";
  canvas.dataset.dir = state.dir;
  canvas.dataset.length = String(state.snake.length);
  const size = cell * GRID;
  const ctx = setupCanvas(canvas, size, size);
  if (!ctx) return;
  ctx.fillStyle = palette.board;
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = palette.tile;
  for (let y = 0; y < GRID; y++) {
    for (let x = y % 2; x < GRID; x += 2) ctx.fillRect(x * cell, y * cell, cell, cell);
  }
  if (state.food) {
    const r = (cell / 2 - 2) * (1 + pulse * 0.12);
    ctx.fillStyle = palette.food;
    ctx.beginPath();
    ctx.arc(state.food.x * cell + cell / 2, state.food.y * cell + cell / 2, Math.max(2, r), 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#34c759";
    ctx.fillRect(state.food.x * cell + cell / 2 - 1, state.food.y * cell + 1, 2, Math.max(2, cell / 5));
  }
  const inset = Math.max(1, cell * 0.08);
  state.snake.forEach((part, index) => {
    ctx.fillStyle = index === 0 ? palette.head : palette.body;
    roundRect(ctx, part.x * cell + inset, part.y * cell + inset, cell - inset * 2, cell - inset * 2, cell * 0.28);
  });
  const head = state.snake[0];
  if (head && cell >= 10) {
    const cx = head.x * cell + cell / 2;
    const cy = head.y * cell + cell / 2;
    const dir = state.queue[0] ?? state.dir;
    const along = cell * 0.18;
    const across = cell * 0.2;
    const eyes =
      dir === "left" || dir === "right"
        ? [
            [cx + (dir === "right" ? along : -along), cy - across],
            [cx + (dir === "right" ? along : -along), cy + across],
          ]
        : [
            [cx - across, cy + (dir === "down" ? along : -along)],
            [cx + across, cy + (dir === "down" ? along : -along)],
          ];
    ctx.fillStyle = palette.eye;
    for (const [ex, ey] of eyes) {
      ctx.beginPath();
      ctx.arc(ex!, ey!, Math.max(1.2, cell * 0.08), 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

export default function SnakeApp({ windowId }: AppProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const boardRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stateRef = useRef<SnakeState>(createSnake(GRID, GRID));
  const paletteRef = useRef<Palette | null>(null);
  const swipeRef = useRef<{ x: number; y: number } | null>(null);
  const [status, setStatus] = useState<Status>("ready");
  const [score, setScore] = useState(0);
  const [cell, setCell] = useState(18);
  const [announcement, setAnnouncement] = useState("");
  const [record, setRecord] = useState(false);
  const [won, setWon] = useState(false);
  const [best, submitBest] = useBestScore("snake");
  const reduced = usePrefersReducedMotion();

  const draw = useEffectEvent((time: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    paletteRef.current ??= readPalette(canvas);
    const pulse = reduced || status !== "playing" ? 0 : Math.sin(time / 180);
    paint(canvas, stateRef.current, cell, paletteRef.current, pulse);
  });

  const gameOver = useEffectEvent((final: SnakeState) => {
    const isRecord = submitBest(final.score);
    setRecord(isRecord);
    setWon(final.won);
    setStatus("over");
    setAnnouncement(
      final.won
        ? `Bravo, le plateau est rempli ! Score final : ${final.score}.`
        : `Partie terminée. Score final : ${final.score}${isRecord ? ", nouveau record" : ""}.`,
    );
  });

  // Taille des cases : le plateau carré occupe tout l'espace disponible.
  useEffect(() => {
    const board = boardRef.current;
    if (!board) return;
    const observer = new ResizeObserver(([entry]) => {
      if (!entry) return;
      const { width, height } = entry.contentRect;
      paletteRef.current = null;
      setCell(Math.max(8, Math.floor(Math.min(width, height) / GRID)));
    });
    observer.observe(board);
    return () => observer.disconnect();
  }, []);

  // Boucle de jeu : un pas toutes les `stepInterval(score)` ms, tant que la partie est en cours.
  useEffect(() => {
    if (status !== "playing") {
      draw(0);
      return;
    }
    let frame = 0;
    let last = performance.now();
    let elapsed = 0;
    const loop = (now: number) => {
      elapsed += now - last;
      last = now;
      let state = stateRef.current;
      const interval = stepInterval(state.score);
      if (elapsed > interval * 4) elapsed = interval;
      while (elapsed >= interval && state.alive) {
        state = step(state);
        elapsed -= interval;
      }
      if (state !== stateRef.current) {
        const previousScore = stateRef.current.score;
        stateRef.current = state;
        if (state.score !== previousScore) {
          setScore(state.score);
          setAnnouncement(`Score : ${state.score}`);
        }
      }
      draw(now);
      if (!state.alive) {
        gameOver(state);
        return;
      }
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, [status]);

  useEffect(() => {
    draw(0);
  }, [cell]);

  useAutoPause(windowId, () => {
    if (status === "playing") {
      setStatus("paused");
      setAnnouncement("Jeu en pause.");
    }
  });

  const focusBoard = () => rootRef.current?.focus({ preventScroll: true });

  const start = () => {
    stateRef.current = createSnake(GRID, GRID);
    paletteRef.current = null;
    setScore(0);
    setRecord(false);
    setStatus("playing");
    setAnnouncement("Nouvelle partie. Score : 0");
    focusBoard();
  };

  const togglePause = () => {
    if (status === "playing") {
      setStatus("paused");
      setAnnouncement("Jeu en pause.");
    } else if (status === "paused") {
      setStatus("playing");
      setAnnouncement("Reprise.");
      focusBoard();
    } else {
      start();
    }
  };

  const steer = (dir: Direction) => {
    if (status === "ready" || status === "over") start();
    if (status === "paused") setStatus("playing");
    stateRef.current = turn(stateRef.current, dir);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    // Touche maintenue : aucune répétition (évite de relancer une partie avec un Espace encore enfoncé).
    if (event.repeat) {
      event.preventDefault();
      return;
    }
    const onButton = (event.target as HTMLElement).closest("button") !== null;
    const dir = KEY_DIRECTIONS[event.key.length === 1 ? event.key.toLowerCase() : event.key];
    if (dir) {
      event.preventDefault();
      steer(dir);
    } else if ((event.key === " " || event.key === "p") && !onButton) {
      event.preventDefault();
      togglePause();
    }
  };

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    swipeRef.current = { x: event.clientX, y: event.clientY };
  };

  const onPointerUp = (event: PointerEvent<HTMLDivElement>) => {
    const origin = swipeRef.current;
    swipeRef.current = null;
    if (!origin) return;
    const dx = event.clientX - origin.x;
    const dy = event.clientY - origin.y;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return;
    steer(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "right" : "left") : dy > 0 ? "down" : "up");
  };

  return (
    <div
      ref={rootRef}
      tabIndex={0}
      onKeyDown={onKeyDown}
      className="flex h-full flex-col bg-mac-window outline-none select-none"
      data-testid="game-snake"
      aria-label="Snake. Flèches ou ZQSD pour diriger, Espace pour la pause."
    >
      <GameToolbar
        stats={[
          { label: "Score", value: score, testId: "snake-score" },
          { label: "Record", value: Math.max(best, score), testId: "snake-best" },
        ]}
      >
        <ToolbarButton
          label={status === "playing" ? "Pause (Espace)" : "Reprendre (Espace)"}
          onClick={togglePause}
          testId="snake-pause"
          disabled={status === "ready" || status === "over"}
        >
          {status === "playing" ? <Pause size={13} /> : <Play size={13} />}
        </ToolbarButton>
        <ToolbarButton label="Nouvelle partie" onClick={start} testId="snake-restart">
          <RotateCcw size={13} />
        </ToolbarButton>
      </GameToolbar>

      <div ref={boardRef} className="relative flex min-h-0 flex-1 items-center justify-center p-3">
        <div
          className="relative touch-none overflow-hidden rounded-[10px] shadow-[0_0_0_0.5px_var(--color-mac-hairline)]"
          onPointerDown={onPointerDown}
          onPointerUp={onPointerUp}
          onPointerCancel={() => (swipeRef.current = null)}
        >
          <canvas
            ref={canvasRef}
            className="block"
            data-testid="snake-board"
            data-status={status}
            role="img"
            aria-label={`Plateau de Snake, score ${score}`}
          />
          {status === "ready" && (
            <GameOverlay
              title="Snake"
              subtitle="Flèches, ZQSD ou glissement du doigt pour diriger. Espace pour la pause."
              actionLabel="Jouer"
              onAction={start}
              testId="snake-overlay"
            />
          )}
          {status === "paused" && (
            <GameOverlay
              title="Pause"
              subtitle="Appuyez sur Espace pour reprendre."
              actionLabel="Reprendre"
              onAction={togglePause}
              testId="snake-overlay"
            />
          )}
          {status === "over" && (
            <GameOverlay
              title={won ? "Plateau rempli !" : "Partie terminée"}
              subtitle={`Score : ${score}${record ? " — nouveau record !" : ""}`}
              actionLabel="Rejouer"
              onAction={start}
              armDelay={400}
              testId="snake-overlay"
            />
          )}
        </div>
      </div>
      <LiveRegion message={announcement} />
    </div>
  );
}

/** Logique pure du Snake : aucune dépendance au DOM, testable avec `npx tsx`. */

export type Point = { x: number; y: number };
export type Direction = "up" | "down" | "left" | "right";

export type SnakeState = {
  cols: number;
  rows: number;
  /** Tête en premier. */
  snake: Point[];
  dir: Direction;
  /** Virages demandés pas encore appliqués (deux au plus, pour les doubles virages rapides). */
  queue: Direction[];
  food: Point | null;
  score: number;
  alive: boolean;
  /** Vrai quand le serpent remplit tout le plateau. */
  won: boolean;
};

export type Random = () => number;

const VECTORS: Record<Direction, Point> = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};

const OPPOSITE: Record<Direction, Direction> = { up: "down", down: "up", left: "right", right: "left" };

export const POINTS_PER_FOOD = 10;

export function samePoint(a: Point, b: Point): boolean {
  return a.x === b.x && a.y === b.y;
}

/** Case libre tirée au hasard, ou null si le serpent occupe tout le plateau. */
export function placeFood(snake: Point[], cols: number, rows: number, random: Random = Math.random): Point | null {
  const taken = new Set(snake.map((p) => p.y * cols + p.x));
  const free: number[] = [];
  for (let i = 0; i < cols * rows; i++) if (!taken.has(i)) free.push(i);
  if (free.length === 0) return null;
  const index = free[Math.floor(random() * free.length)] ?? free[0]!;
  return { x: index % cols, y: Math.floor(index / cols) };
}

export function createSnake(cols = 20, rows = 20, random: Random = Math.random): SnakeState {
  const y = Math.floor(rows / 2);
  const x = Math.floor(cols / 3);
  const snake = [
    { x, y },
    { x: x - 1, y },
    { x: x - 2, y },
  ];
  return {
    cols,
    rows,
    snake,
    dir: "right",
    queue: [],
    food: placeFood(snake, cols, rows, random),
    score: 0,
    alive: true,
    won: false,
  };
}

/** Met un virage en file ; ignore le demi-tour et les répétitions. */
export function turn(state: SnakeState, dir: Direction): SnakeState {
  const last = state.queue[state.queue.length - 1] ?? state.dir;
  if (dir === last || dir === OPPOSITE[last] || state.queue.length >= 2) return state;
  return { ...state, queue: [...state.queue, dir] };
}

/** Avance d'une case : mange, grandit, ou meurt contre un mur ou son propre corps. */
export function step(state: SnakeState, random: Random = Math.random): SnakeState {
  if (!state.alive) return state;
  const [nextDir = state.dir, ...queue] = state.queue;
  const head = state.snake[0]!;
  const vector = VECTORS[nextDir];
  const next = { x: head.x + vector.x, y: head.y + vector.y };
  const eats = state.food !== null && samePoint(next, state.food);
  // La queue libère sa case pendant ce pas, sauf si le serpent grandit.
  const body = eats ? state.snake : state.snake.slice(0, -1);
  const outside = next.x < 0 || next.y < 0 || next.x >= state.cols || next.y >= state.rows;
  if (outside || body.some((p) => samePoint(p, next))) {
    return { ...state, dir: nextDir, queue, alive: false };
  }
  const snake = [next, ...body];
  if (!eats) return { ...state, snake, dir: nextDir, queue };
  const food = placeFood(snake, state.cols, state.rows, random);
  return {
    ...state,
    snake,
    dir: nextDir,
    queue,
    food,
    score: state.score + POINTS_PER_FOOD,
    alive: food !== null,
    won: food === null,
  };
}

/** Durée d'un pas (ms) : la vitesse augmente à chaque fruit mangé, jusqu'à un plancher. */
export function stepInterval(score: number): number {
  const eaten = Math.floor(score / POINTS_PER_FOOD);
  return Math.max(55, 150 - eaten * 4);
}

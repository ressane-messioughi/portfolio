/** Logique pure du Tetris (7 tétriminos, rotation SRS avec wall kicks), sans DOM. */

export const COLS = 10;
export const ROWS = 20;

export type PieceType = "I" | "O" | "T" | "S" | "Z" | "J" | "L";
export const PIECE_TYPES: PieceType[] = ["I", "O", "T", "S", "Z", "J", "L"];

/** 0 = vide, sinon index (1 à 7) dans PIECE_TYPES + 1. */
export type Cell = number;
export type Board = Cell[][];

export type ActivePiece = { type: PieceType; rot: number; x: number; y: number };

export type TetrisState = {
  board: Board;
  piece: ActivePiece;
  next: PieceType;
  bag: PieceType[];
  score: number;
  lines: number;
  level: number;
  over: boolean;
  /** Lignes effacées par le dernier verrouillage (pour l'animation et l'annonce). */
  lastCleared: number;
};

export type Random = () => number;

/** Positions d'apparition (orientation 0) dans leur boîte, conformes au SRS. */
const SPAWN_SHAPES: Record<PieceType, number[][]> = {
  I: [
    [0, 0, 0, 0],
    [1, 1, 1, 1],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
  ],
  O: [
    [1, 1],
    [1, 1],
  ],
  T: [
    [0, 1, 0],
    [1, 1, 1],
    [0, 0, 0],
  ],
  S: [
    [0, 1, 1],
    [1, 1, 0],
    [0, 0, 0],
  ],
  Z: [
    [1, 1, 0],
    [0, 1, 1],
    [0, 0, 0],
  ],
  J: [
    [1, 0, 0],
    [1, 1, 1],
    [0, 0, 0],
  ],
  L: [
    [0, 0, 1],
    [1, 1, 1],
    [0, 0, 0],
  ],
};

function rotateClockwise(matrix: number[][]): number[][] {
  const n = matrix.length;
  return matrix.map((_, y) => matrix.map((__, x) => matrix[n - 1 - x]![y]!));
}

/** Les 4 orientations de chaque pièce, en liste de cases [x, y] relatives à la boîte. */
const ROTATIONS: Record<PieceType, [number, number][][]> = Object.fromEntries(
  PIECE_TYPES.map((type) => {
    const states: [number, number][][] = [];
    let matrix = SPAWN_SHAPES[type];
    for (let r = 0; r < 4; r++) {
      const cells: [number, number][] = [];
      matrix.forEach((row, y) => row.forEach((v, x) => v && cells.push([x, y])));
      states.push(cells);
      matrix = rotateClockwise(matrix);
    }
    return [type, states];
  }),
) as Record<PieceType, [number, number][][]>;

/** Décalages SRS (x vers la droite, y vers le BAS) testés pour la rotation `from` → `from+1` (sens horaire). */
const KICKS_JLSTZ: [number, number][][] = [
  [
    [0, 0],
    [-1, 0],
    [-1, -1],
    [0, 2],
    [-1, 2],
  ],
  [
    [0, 0],
    [1, 0],
    [1, 1],
    [0, -2],
    [1, -2],
  ],
  [
    [0, 0],
    [1, 0],
    [1, -1],
    [0, 2],
    [1, 2],
  ],
  [
    [0, 0],
    [-1, 0],
    [-1, 1],
    [0, -2],
    [-1, -2],
  ],
];
const KICKS_I: [number, number][][] = [
  [
    [0, 0],
    [-2, 0],
    [1, 0],
    [-2, 1],
    [1, -2],
  ],
  [
    [0, 0],
    [-1, 0],
    [2, 0],
    [-1, -2],
    [2, 1],
  ],
  [
    [0, 0],
    [2, 0],
    [-1, 0],
    [2, -1],
    [-1, 2],
  ],
  [
    [0, 0],
    [1, 0],
    [-2, 0],
    [1, 2],
    [-2, -1],
  ],
];

export function pieceCells(piece: ActivePiece): [number, number][] {
  return ROTATIONS[piece.type][piece.rot]!.map(([x, y]) => [piece.x + x, piece.y + y]);
}

export function cellValue(type: PieceType): Cell {
  return PIECE_TYPES.indexOf(type) + 1;
}

export function emptyBoard(): Board {
  return Array.from({ length: ROWS }, () => Array<Cell>(COLS).fill(0));
}

/** Vrai si la pièce sort du plateau ou chevauche un bloc. Les cases au-dessus du plateau (y < 0) sont permises. */
export function collides(board: Board, piece: ActivePiece): boolean {
  return pieceCells(piece).some(([x, y]) => x < 0 || x >= COLS || y >= ROWS || (y >= 0 && board[y]![x] !== 0));
}

function shuffledBag(random: Random): PieceType[] {
  const bag = [...PIECE_TYPES];
  for (let i = bag.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [bag[i], bag[j]] = [bag[j]!, bag[i]!];
  }
  return bag;
}

function spawn(type: PieceType): ActivePiece {
  return { type, rot: 0, x: type === "O" ? 4 : 3, y: type === "I" ? -1 : 0 };
}

function draw(bag: PieceType[], random: Random): { type: PieceType; bag: PieceType[] } {
  const pool = bag.length > 0 ? bag : shuffledBag(random);
  return { type: pool[0]!, bag: pool.slice(1) };
}

export function createTetris(random: Random = Math.random): TetrisState {
  const first = draw([], random);
  const second = draw(first.bag, random);
  return {
    board: emptyBoard(),
    piece: spawn(first.type),
    next: second.type,
    bag: second.bag,
    score: 0,
    lines: 0,
    level: 1,
    over: false,
    lastCleared: 0,
  };
}

/** Retire les lignes pleines et ajoute des lignes vides en haut. */
export function clearLines(board: Board): { board: Board; cleared: number; rows: number[] } {
  const rows: number[] = [];
  const kept = board.filter((row, y) => {
    const full = row.every((c) => c !== 0);
    if (full) rows.push(y);
    return !full;
  });
  const fresh = Array.from({ length: rows.length }, () => Array<Cell>(COLS).fill(0));
  return { board: [...fresh, ...kept], cleared: rows.length, rows };
}

const LINE_POINTS = [0, 100, 300, 500, 800];

export function levelForLines(lines: number): number {
  return Math.floor(lines / 10) + 1;
}

/** Intervalle de gravité (ms) selon le niveau. */
export function dropInterval(level: number): number {
  return Math.max(70, Math.round(800 * Math.pow(0.82, level - 1)));
}

/** Fige la pièce, efface les lignes, fait apparaître la suivante (ou termine la partie). */
function lock(state: TetrisState, bonus = 0): TetrisState {
  const board = state.board.map((row) => [...row]);
  let above = false;
  for (const [x, y] of pieceCells(state.piece)) {
    if (y < 0) above = true;
    else board[y]![x] = cellValue(state.piece.type);
  }
  const { board: clearedBoard, cleared } = clearLines(board);
  const lines = state.lines + cleared;
  const score = state.score + bonus + LINE_POINTS[cleared]! * state.level;
  const level = levelForLines(lines);
  const nextDraw = draw(state.bag, Math.random);
  const piece = spawn(state.next);
  const over = above || collides(clearedBoard, piece);
  return {
    ...state,
    board: clearedBoard,
    piece,
    next: nextDraw.type,
    bag: nextDraw.bag,
    score,
    lines,
    level,
    over,
    lastCleared: cleared,
  };
}

function withPiece(state: TetrisState, piece: ActivePiece): TetrisState {
  return collides(state.board, piece) ? state : { ...state, piece, lastCleared: 0 };
}

export function move(state: TetrisState, dx: number): TetrisState {
  if (state.over) return state;
  return withPiece(state, { ...state.piece, x: state.piece.x + dx });
}

/** Rotation horaire (dir = 1) ou antihoraire (dir = -1) avec les wall kicks SRS. */
export function rotate(state: TetrisState, dir: 1 | -1 = 1): TetrisState {
  if (state.over || state.piece.type === "O") return state;
  const from = state.piece.rot;
  const to = (from + dir + 4) % 4;
  const table = state.piece.type === "I" ? KICKS_I : KICKS_JLSTZ;
  // Antihoraire : décalages opposés de la rotation horaire inverse (to → from).
  const kicks = dir === 1 ? table[from]! : table[to]!.map(([x, y]) => [-x, -y] as [number, number]);
  for (const [kx, ky] of kicks) {
    const candidate = { ...state.piece, rot: to, x: state.piece.x + kx, y: state.piece.y + ky };
    if (!collides(state.board, candidate)) return { ...state, piece: candidate, lastCleared: 0 };
  }
  return state;
}

/** Gravité : descend d'une case ou se verrouille. */
export function tick(state: TetrisState): TetrisState {
  if (state.over) return state;
  const down = { ...state.piece, y: state.piece.y + 1 };
  return collides(state.board, down) ? lock(state) : { ...state, piece: down, lastCleared: 0 };
}

/** Chute douce : comme la gravité, avec 1 point par case. */
export function softDrop(state: TetrisState): TetrisState {
  if (state.over) return state;
  const down = { ...state.piece, y: state.piece.y + 1 };
  return collides(state.board, down) ? lock(state) : { ...state, piece: down, score: state.score + 1, lastCleared: 0 };
}

export function ghostY(state: TetrisState): number {
  let y = state.piece.y;
  while (!collides(state.board, { ...state.piece, y: y + 1 })) y++;
  return y;
}

/** Chute instantanée : 2 points par case, puis verrouillage. */
export function hardDrop(state: TetrisState): TetrisState {
  if (state.over) return state;
  const y = ghostY(state);
  return lock({ ...state, piece: { ...state.piece, y } }, (y - state.piece.y) * 2);
}

/** Cases d'une pièce à l'orientation 0, pour l'aperçu « Suivante ». */
export function previewCells(type: PieceType): [number, number][] {
  return ROTATIONS[type][0]!;
}

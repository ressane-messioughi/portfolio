/**
 * IA d'échecs : negamax alpha-bêta (approfondissement itératif jusqu'à `maxDepth`), recherche de calme sur
 * les prises, évaluation matériel + tables de position. Le budget de temps garantit une réponse rapide.
 * Aucune dépendance au DOM : s'exécute dans un Web Worker (ai.worker.ts) ou directement.
 */
import { Chess, type Move, type PieceSymbol } from "chess.js";

export type AiMove = { from: string; to: string; promotion?: PieceSymbol; san: string };
export type AiOptions = { maxDepth?: number; timeLimitMs?: number; random?: () => number };

const VALUES: Record<PieceSymbol, number> = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };
const MATE = 100_000;

/* Tables « Simplified Evaluation Function », vues des blancs : ligne 0 = 8e rangée. */
const PST: Record<PieceSymbol, number[]> = {
  p: [
    0, 0, 0, 0, 0, 0, 0, 0, 50, 50, 50, 50, 50, 50, 50, 50, 10, 10, 20, 30, 30, 20, 10, 10, 5, 5, 10, 25, 25, 10, 5, 5,
    0, 0, 0, 20, 20, 0, 0, 0, 5, -5, -10, 0, 0, -10, -5, 5, 5, 10, 10, -20, -20, 10, 10, 5, 0, 0, 0, 0, 0, 0, 0, 0,
  ],
  n: [
    -50, -40, -30, -30, -30, -30, -40, -50, -40, -20, 0, 0, 0, 0, -20, -40, -30, 0, 10, 15, 15, 10, 0, -30, -30, 5, 15,
    20, 20, 15, 5, -30, -30, 0, 15, 20, 20, 15, 0, -30, -30, 5, 10, 15, 15, 10, 5, -30, -40, -20, 0, 5, 5, 0, -20, -40,
    -50, -40, -30, -30, -30, -30, -40, -50,
  ],
  b: [
    -20, -10, -10, -10, -10, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 10, 10, 5, 0, -10, -10, 5, 5, 10, 10,
    5, 5, -10, -10, 0, 10, 10, 10, 10, 0, -10, -10, 10, 10, 10, 10, 10, 10, -10, -10, 5, 0, 0, 0, 0, 5, -10, -20, -10,
    -10, -10, -10, -10, -10, -20,
  ],
  r: [
    0, 0, 0, 0, 0, 0, 0, 0, 5, 10, 10, 10, 10, 10, 10, 5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0,
    0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, 0, 0, 0, 5, 5, 0, 0, 0,
  ],
  q: [
    -20, -10, -10, -5, -5, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 5, 5, 5, 0, -10, -5, 0, 5, 5, 5, 5, 0,
    -5, 0, 0, 5, 5, 5, 5, 0, -5, -10, 5, 5, 5, 5, 5, 0, -10, -10, 0, 5, 0, 0, 0, 0, -10, -20, -10, -10, -5, -5, -10,
    -10, -20,
  ],
  k: [
    -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40,
    -30, -30, -40, -40, -50, -50, -40, -40, -30, -20, -30, -30, -40, -40, -30, -30, -20, -10, -20, -20, -20, -20, -20,
    -20, -10, 20, 20, 0, 0, 0, 0, 20, 20, 20, 30, 10, 0, 0, 10, 30, 20,
  ],
};

/** Évaluation statique du point de vue des blancs (centipions). */
export function evaluate(chess: Chess): number {
  let score = 0;
  const board = chess.board();
  for (let r = 0; r < 8; r++) {
    const row = board[r]!;
    for (let c = 0; c < 8; c++) {
      const piece = row[c];
      if (!piece) continue;
      const index = piece.color === "w" ? r * 8 + c : (7 - r) * 8 + c;
      const value = VALUES[piece.type] + PST[piece.type][index]!;
      score += piece.color === "w" ? value : -value;
    }
  }
  return score;
}

class Timeout extends Error {}

function orderMoves(moves: Move[]): Move[] {
  const weight = (m: Move) =>
    (m.promotion ? VALUES[m.promotion] * 10 : 0) + (m.captured ? VALUES[m.captured] * 10 - VALUES[m.piece] : 0);
  return moves.sort((a, b) => weight(b) - weight(a));
}

type Search = { chess: Chess; deadline: number; nodes: number };

function checkTime(search: Search): void {
  search.nodes++;
  if ((search.nodes & 255) === 0 && Date.now() > search.deadline) throw new Timeout();
}

/** Recherche de calme : ne prolonge que les prises pour éviter l'effet d'horizon. */
function quiesce(search: Search, alpha: number, beta: number, sign: number, depth: number): number {
  checkTime(search);
  const standPat = sign * evaluate(search.chess);
  if (standPat >= beta) return standPat;
  if (standPat > alpha) alpha = standPat;
  if (depth <= 0) return alpha;
  const captures = orderMoves(search.chess.moves({ verbose: true }).filter((m) => m.captured || m.promotion));
  for (const m of captures) {
    search.chess.move(m);
    const score = -quiesce(search, -beta, -alpha, -sign, depth - 1);
    search.chess.undo();
    if (score >= beta) return score;
    if (score > alpha) alpha = score;
  }
  return alpha;
}

function negamax(search: Search, depth: number, alpha: number, beta: number, sign: number, ply: number): number {
  checkTime(search);
  const moves = search.chess.moves({ verbose: true });
  if (moves.length === 0) return search.chess.inCheck() ? -MATE + ply : 0;
  if (depth === 0) return quiesce(search, alpha, beta, sign, 4);
  let best = -Infinity;
  for (const m of orderMoves(moves)) {
    search.chess.move(m);
    const score = -negamax(search, depth - 1, -beta, -alpha, -sign, ply + 1);
    search.chess.undo();
    if (score > best) best = score;
    if (score > alpha) alpha = score;
    if (alpha >= beta) break;
  }
  return best;
}

function toAiMove(m: Move): AiMove {
  return { from: m.from, to: m.to, san: m.san, ...(m.promotion ? { promotion: m.promotion } : {}) };
}

/** Meilleur coup pour le camp au trait, ou null si la partie est finie. */
export function findBestMove(fen: string, options: AiOptions = {}): AiMove | null {
  const { maxDepth = 3, timeLimitMs = 1500, random = Math.random } = options;
  const chess = new Chess(fen);
  const rootMoves = chess.moves({ verbose: true });
  if (rootMoves.length === 0) return null;
  // Mélange initial : deux coups de même valeur ne sont pas toujours joués dans le même ordre.
  for (let i = rootMoves.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [rootMoves[i], rootMoves[j]] = [rootMoves[j]!, rootMoves[i]!];
  }
  let ordered = orderMoves(rootMoves);
  let bestMove = ordered[0]!;
  const sign = chess.turn() === "w" ? 1 : -1;
  const search: Search = { chess, deadline: Date.now() + timeLimitMs, nodes: 0 };

  for (let depth = 1; depth <= maxDepth; depth++) {
    try {
      let alpha = -Infinity;
      let depthBest = ordered[0]!;
      const scores = new Map<Move, number>();
      for (const m of ordered) {
        chess.move(m);
        const score = -negamax(search, depth - 1, -Infinity, -alpha, -sign, 1);
        chess.undo();
        scores.set(m, score);
        if (score > alpha) {
          alpha = score;
          depthBest = m;
        }
      }
      bestMove = depthBest;
      // Le meilleur coup de cette profondeur est examiné en premier à la suivante.
      ordered = [...ordered].sort((a, b) => (scores.get(b) ?? 0) - (scores.get(a) ?? 0));
      if (alpha >= MATE - 100) break;
    } catch (error) {
      if (!(error instanceof Timeout)) throw error;
      // Profondeur inachevée : on garde le résultat de la précédente (l'instance `chess` est abandonnée).
      break;
    }
  }
  return toAiMove(bestMove);
}

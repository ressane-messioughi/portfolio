/// <reference lib="webworker" />
import { findBestMove, type AiMove } from "./ai";

export type AiRequest = { id: number; fen: string; maxDepth: number };
export type AiResponse = { id: number; move: AiMove | null };

self.onmessage = (event: MessageEvent<AiRequest>) => {
  const { id, fen, maxDepth } = event.data;
  const move = findBestMove(fen, { maxDepth, timeLimitMs: 1500 });
  const response: AiResponse = { id, move };
  self.postMessage(response);
};

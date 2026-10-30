import { lazy } from "react";
import type { AppDefinition } from "../types";

export type GameId = "snake" | "chess" | "tetris";
/** Même forme qu'une entrée de `apps` dans registry.ts ; il reste à ajouter les ids à `AppId`. */
export type GameDefinition = Omit<AppDefinition, "id"> & { id: GameId };

/* Chargement différé : chaque jeu (et chess.js) reste dans son propre chunk. */
export const SnakeApp = lazy(() => import("./snake/SnakeApp"));
export const ChessApp = lazy(() => import("./chess/ChessApp"));
export const TetrisApp = lazy(() => import("./tetris/TetrisApp"));

const svg = (body: string) =>
  `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">${body}</svg>`)}`;

/** Fond « squircle » d'icône d'app, avec léger reflet. */
const squircle = (id: string, from: string, to: string) =>
  `<defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient></defs>` +
  `<rect x="6" y="6" width="116" height="116" rx="27" fill="url(#${id})"/>` +
  `<rect x="6.5" y="6.5" width="115" height="115" rx="26.5" fill="none" stroke="#fff" stroke-opacity=".18"/>`;

export const SNAKE_ICON = svg(
  squircle("g", "#3ddc6a", "#14833a") +
    `<path d="M34 88 H70 a14 14 0 0 0 0-28 H58 a14 14 0 0 1 0-28 H90" fill="none" stroke="#eafff0" stroke-width="13" stroke-linecap="round" stroke-linejoin="round"/>` +
    `<circle cx="90" cy="32" r="3" fill="#14833a"/>` +
    `<circle cx="92" cy="88" r="8" fill="#ff453a"/><path d="M92 80 q2-6 7-7" stroke="#0b5b25" stroke-width="3" fill="none" stroke-linecap="round"/>`,
);

export const CHESS_ICON = svg(
  squircle("c", "#b98b5f", "#6e4a2c") +
    `<path d="M40 100 h48 v-8 a4 4 0 0 0-4-4 H44 a4 4 0 0 0-4 4z" fill="#f7efe3"/>` +
    `<path d="M47 88 l4-34 h26 l4 34z" fill="#f7efe3"/>` +
    `<path d="M44 54 V34 h9 v8 h7 v-8 h8 v8 h7 v-8 h9 v20z" fill="#f7efe3"/>` +
    `<path d="M47 88 l4-34 h26 l4 34z M44 54 V34 h9 v8 h7 v-8 h8 v8 h7 v-8 h9 v20z" fill="none" stroke="#3b2614" stroke-opacity=".35" stroke-width="2"/>`,
);

const tetrisBlock = (x: number, y: number, color: string) =>
  `<rect x="${x}" y="${y}" width="20" height="20" rx="4" fill="${color}"/><rect x="${x + 3}" y="${y + 3}" width="14" height="3" rx="1.5" fill="#fff" fill-opacity=".35"/>`;

export const TETRIS_ICON = svg(
  squircle("t", "#2c2c3a", "#101018") +
    (
      [
        [34, 30, "#bf5af2"],
        [54, 30, "#bf5af2"],
        [74, 30, "#bf5af2"],
        [54, 50, "#bf5af2"],
        [24, 78, "#0a84ff"],
        [24, 98, "#0a84ff"],
        [44, 98, "#0a84ff"],
        [44, 78, "#ffd60a"],
        [64, 78, "#ffd60a"],
        [64, 98, "#30d158"],
        [84, 98, "#30d158"],
        [84, 78, "#ff453a"],
      ] as const
    )
      .map(([x, y, color]) => tetrisBlock(x, y, color))
      .join(""),
);

export const games: GameDefinition[] = [
  {
    id: "snake",
    title: "Snake",
    icon: SNAKE_ICON,
    component: SnakeApp,
    defaultSize: { w: 520, h: 600 },
    minSize: { w: 320, h: 380 },
    showInDock: false,
    hashSlug: "snake",
  },
  {
    id: "chess",
    title: "Échecs",
    icon: CHESS_ICON,
    component: ChessApp,
    defaultSize: { w: 860, h: 640 },
    minSize: { w: 380, h: 480 },
    showInDock: false,
    hashSlug: "echecs",
  },
  {
    id: "tetris",
    title: "Tetris",
    icon: TETRIS_ICON,
    component: TetrisApp,
    defaultSize: { w: 520, h: 640 },
    minSize: { w: 360, h: 460 },
    showInDock: false,
    hashSlug: "tetris",
  },
];

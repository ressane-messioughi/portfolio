import type { CSSProperties } from "react";
import type { ImageVariants } from "@/api/types";
import { apiFetch } from "@/lib/api";

/** API §6 quindecies (v1.12). Coordonnées en % (0..100), x + w ≤ 100, y + h ≤ 100. Texte des bulles = texte brut. */
export type BubbleKind = "speech" | "thought" | "caption" | "shout";
export type BubbleTail = "none" | "bottom-left" | "bottom-right" | "top-left" | "top-right" | "left" | "right";
export type Bubble = {
  id: string;
  kind: BubbleKind;
  x: number;
  y: number;
  w: number;
  h: number;
  text: string;
  tail: BubbleTail;
  fontSize: "sm" | "md" | "lg";
};
export type Panel = {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  imageUrl: string | null;
  fit: "cover" | "contain";
  focalX: number;
  focalY: number;
  background: "white" | "black" | "paper";
  bubbles: Bubble[];
};
export type PageAspect = "portrait" | "landscape" | "square";
export type ComicPage = { id: string; aspect: PageAspect; template: string | null; panels: Panel[] };
export type Comic = {
  id: number;
  slug: string;
  title: string;
  description: string | null;
  coverUrl: string | null;
  status: "draft" | "published";
  readingDirection: "ltr" | "rtl";
  pages: ComicPage[];
  order: number;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
  imageVariants: Record<string, ImageVariants>;
};
export type ComicSummary = Omit<Comic, "pages"> & { pageCount: number };

export const COMICS_PATH = "/api/comics";
export const comicPath = (slug: string) => `${COMICS_PATH}/${encodeURIComponent(slug)}`;

export async function fetchComic(slug: string, signal?: AbortSignal): Promise<Comic> {
  return apiFetch<Comic>(comicPath(slug), { signal });
}

/** R-54 : seul format d'image accepté (cases, couverture) ; toute autre valeur n'est jamais rendue. */
const MEDIA_URL = /^\/(uploads|assets)\/[A-Za-z0-9._/-]+$/;
export function isMediaUrl(value: unknown): value is string {
  return typeof value === "string" && value.length <= 500 && MEDIA_URL.test(value) && !value.includes("..");
}

export const LIMITS = { pages: 300, panels: 16, bubbles: 12, bubbleText: 500 } as const;

/** Rapport largeur / hauteur d'une planche. */
export const ASPECT_RATIO: Record<PageAspect, number> = { portrait: 2 / 3, landscape: 3 / 2, square: 1 };

export const uid = (prefix: string) => `${prefix}-${Math.random().toString(36).slice(2, 10)}`;

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));
const round = (n: number) => Math.round(n * 100) / 100;

/** Rectangle borné au cadre 0..100 (taille minimale 3 %). */
export function clampRect<T extends { x: number; y: number; w: number; h: number }>(rect: T): T {
  const w = round(clamp(rect.w, 3, 100));
  const h = round(clamp(rect.h, 3, 100));
  return { ...rect, w, h, x: round(clamp(rect.x, 0, 100 - w)), y: round(clamp(rect.y, 0, 100 - h)) };
}

/** Position absolue en % d'un rectangle (case dans la planche, bulle dans la case). */
/** Nombre fini borné à 0..100 (données reçues non fiables : NaN, Infinity → 0). */
const finite = (n: unknown) => (typeof n === "number" && Number.isFinite(n) ? Math.min(100, Math.max(0, n)) : 0);
const pct = (n: unknown) => `${finite(n)}%`;
export const rectStyle = (r: { x: number; y: number; w: number; h: number }): CSSProperties => ({
  left: pct(r.x),
  top: pct(r.y),
  width: pct(r.w),
  height: pct(r.h),
});

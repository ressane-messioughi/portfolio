import { uid, type ComicPage, type PageAspect, type Panel } from "./comics";

type Rect = [x: number, y: number, w: number, h: number];
export type ComicTemplate = { id: string; label: string; rects: Rect[] };

const G = 2; // gouttière (%)
const half = (100 - 3 * G) / 2;
const third = (100 - 4 * G) / 3;

/** Gabarits de planche (gouttières de 2 %). Le nom est enregistré dans `ComicPage.template` (informatif). */
export const TEMPLATES: ComicTemplate[] = [
  { id: "single", label: "Pleine page", rects: [[G, G, 100 - 2 * G, 100 - 2 * G]] },
  {
    id: "two-rows",
    label: "2 bandes",
    rects: [
      [G, G, 100 - 2 * G, half],
      [G, 2 * G + half, 100 - 2 * G, half],
    ],
  },
  {
    id: "two-cols",
    label: "2 colonnes",
    rects: [
      [G, G, half, 100 - 2 * G],
      [2 * G + half, G, half, 100 - 2 * G],
    ],
  },
  {
    id: "three-strips",
    label: "3 bandes",
    rects: [0, 1, 2].map((i) => [G, G + i * (third + G), 100 - 2 * G, third] as Rect),
  },
  {
    id: "grid-4",
    label: "Grille 4",
    rects: [0, 1].flatMap((row) =>
      [0, 1].map((col) => [G + col * (half + G), G + row * (half + G), half, half] as Rect),
    ),
  },
  {
    id: "hero-3",
    label: "Grande case + 2",
    rects: [
      [G, G, 100 - 2 * G, half],
      [G, 2 * G + half, half, half],
      [2 * G + half, 2 * G + half, half, half],
    ],
  },
  {
    id: "grid-6",
    label: "Grille 6",
    rects: [0, 1, 2].flatMap((row) =>
      [0, 1].map((col) => [G + col * (half + G), G + row * (third + G), half, third] as Rect),
    ),
  },
];

const r2 = (n: number) => Math.round(n * 100) / 100;

export function panelsFromTemplate(template: ComicTemplate): Panel[] {
  return template.rects.map(([x, y, w, h]) => ({
    id: uid("case"),
    x: r2(x),
    y: r2(y),
    w: r2(w),
    h: r2(h),
    imageUrl: null,
    fit: "cover",
    focalX: 50,
    focalY: 50,
    background: "white",
    bubbles: [],
  }));
}

export function newPage(templateId = "three-strips", aspect: PageAspect = "portrait"): ComicPage {
  const template = TEMPLATES.find((t) => t.id === templateId) ?? TEMPLATES[0];
  return { id: uid("page"), aspect, template: template.id, panels: panelsFromTemplate(template) };
}

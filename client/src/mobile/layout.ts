import type { AppDefinition, AppId } from "@/apps/registry";
import type { Viewport } from "./useViewport";

export type FormFactor = "phone" | "tablet";

export type HomeLayout = {
  form: FormFactor;
  landscape: boolean;
  /** iPhone à petit écran (SE) ou en paysage : barre d'état classique, sans Dynamic Island. */
  compact: boolean;
  cols: number;
  rows: number;
  icon: number;
  /** Les widgets 2×2 ne s'affichent que si la grille a au moins 3 rangées. */
  widgets: boolean;
  /** Grand titre iOS dans les apps (masqué en paysage sur iPhone). */
  largeTitle: boolean;
};

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** Grille iOS (4 colonnes) ou iPadOS (5 en portrait, 6 en paysage), rangées selon la hauteur disponible. */
export function computeLayout(form: FormFactor, { width, height }: Viewport): HomeLayout {
  const landscape = width > height;
  if (form === "phone") {
    const compact = landscape || height < 700;
    const icon = clamp(Math.round(Math.min(width, landscape ? height * 1.2 : width) * 0.155), 52, 64);
    const cols = landscape ? clamp(Math.floor(width / 100), 5, 8) : 4;
    // Barre d'état + texte d'accueil + points + Dock.
    const chrome = landscape ? 24 + 30 + icon + 28 : (compact ? 28 : 54) + 56 + 30 + icon + 44;
    const rows = clamp(Math.floor((height - chrome) / (icon + 36)), 1, 6);
    return { form, landscape, compact, cols, rows, icon, widgets: rows >= 3, largeTitle: !landscape };
  }
  const icon = clamp(Math.round(Math.min(width, height) * 0.09), 64, 84);
  const cols = landscape ? 6 : 5;
  const chrome = 28 + 72 + 30 + icon + 52;
  const rows = clamp(Math.floor((height - chrome) / (icon + 44)), 3, 6);
  return { form, landscape, compact: false, cols, rows, icon, widgets: true, largeTitle: height >= 600 };
}

/** Apps fixées dans le Dock (comme Téléphone, Safari, Messages, Musique sur un iPhone). */
export const DOCK_APPS: AppId[] = ["messages", "safari", "music", "contact"];

/** Répartition par page ; les apps absentes de ces listes vont en fin de deuxième page. */
const PAGE_GROUPS: AppId[][] = [
  ["projects", "cv", "blog", "about", "admin"],
  ["terminal", "quicktime", "arcade", "login"],
];

/** Jamais sur l'écran d'accueil : les jeux sont dans le dossier « Jeux », Aperçu s'ouvre avec un document. */
const HIDDEN: AppId[] = ["preview", "snake", "chess", "tetris"];

export type WidgetId = "photo" | "calendar" | "links" | "visitors" | "skills" | `custom-${string}`;
/** v1.13 : `cols`/`rows` = cases occupées (2×2 par défaut ; widgets larges 4×2, grands 4×4). */
export type HomeItem =
  { kind: "app"; app: AppDefinition } | { kind: "widget"; id: WidgetId; cols?: number; rows?: number };
export type ExtraWidget = { id: WidgetId; cols: number; rows: number };

/** Pages de l'écran d'accueil : widgets 2×2 en tête de page, puis apps ; débordement sur une page suivante. */
export function buildPages(
  apps: AppDefinition[],
  layout: HomeLayout,
  visitors = false,
  extra: ExtraWidget[] = [],
): HomeItem[][] {
  const available = apps.filter((app) => !HIDDEN.includes(app.id) && !DOCK_APPS.includes(app.id));
  const known = new Set(PAGE_GROUPS.flat());
  const groups = PAGE_GROUPS.map((ids) => ids.flatMap((id) => available.filter((app) => app.id === id)));
  groups[groups.length - 1].push(...available.filter((app) => !known.has(app.id)));

  const widgetsByGroup: WidgetId[][] = !layout.widgets
    ? [[], []]
    : layout.form === "tablet"
      ? [["photo", "calendar"], ["links"]]
      : [["photo", "links"], ["calendar"]];
  // v1.10 — widget Visiteurs (réglage `visitorWidget.ios`) : sur la deuxième page, à côté du calendrier / des liens.
  if (layout.widgets && visitors) widgetsByGroup[1] = [...widgetsByGroup[1], "visitors"];

  const capacity = layout.cols * layout.rows;
  const pages: HomeItem[][] = [];
  groups.forEach((group, index) => {
    const widgets = widgetsByGroup[index] ?? [];
    let page: HomeItem[] = widgets.map((id) => ({ kind: "widget", id }));
    let used = widgets.length * 4;
    for (const app of group) {
      if (used >= capacity) {
        pages.push(page);
        page = [];
        used = 0;
      }
      page.push({ kind: "app", app });
      used += 1;
    }
    if (page.length > 0) pages.push(page);
  });

  // v1.13 : Compétences et widgets personnalisés (réglage « iPhone ») : pages de widgets après les apps.
  if (layout.widgets && extra.length > 0) {
    let page: HomeItem[] = [];
    let used = 0;
    for (const w of extra) {
      const cols = Math.min(w.cols, layout.cols);
      const rows = Math.min(w.rows, layout.rows);
      if (used + cols * rows > capacity && page.length > 0) {
        pages.push(page);
        page = [];
        used = 0;
      }
      page.push({ kind: "widget", id: w.id, cols, rows });
      used += cols * rows;
    }
    if (page.length > 0) pages.push(page);
  }
  return pages;
}

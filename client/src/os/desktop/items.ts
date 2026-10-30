import type { CSSProperties } from "react";
import type { DesktopItemOverride, DesktopShortcut } from "@/api/types";
import { useSettingsStore } from "@/store/settings";

/** Hauteur de la barre de menus : la zone du bureau (repère des positions en %) commence dessous. */
export const DESKTOP_TOP = 28;

export type DesktopItemKind = "icon" | "widget";

export type DesktopItemMeta = {
  /** Identifiant du contrat (API §6 bis) : `app:<id>`, `widget:<id>` ; les raccourcis sont `shortcut:<id>`. */
  id: string;
  kind: DesktopItemKind;
  /** Libellé par défaut (icônes) ou nom du widget (admin). */
  label: string;
  requiresAuth?: boolean;
  /** Le libellé et l'icône sont personnalisables (icônes et raccourcis seulement). */
  customizable: boolean;
};

/** Éléments fixes du bureau, dans l'ordre d'affichage par défaut (PLAN §1 sexies). */
export const DESKTOP_ITEMS: DesktopItemMeta[] = [
  { id: "app:projects", kind: "icon", label: "PROJETS", customizable: true },
  { id: "app:blog", kind: "icon", label: "Blog", customizable: true },
  { id: "app:contact", kind: "icon", label: "CONTACT", customizable: true },
  { id: "app:cv", kind: "icon", label: "CV-MESSIOUGHI-RESSANE.pdf", customizable: true },
  { id: "app:about", kind: "icon", label: "Moi.png", customizable: true },
  { id: "app:arcade", kind: "icon", label: "JEUX", customizable: true },
  { id: "app:github", kind: "icon", label: "GitHub", customizable: true },
  { id: "app:linkedin", kind: "icon", label: "LinkedIn", customizable: true },
  { id: "app:admin", kind: "icon", label: "RÉGLAGES", requiresAuth: true, customizable: true },
  { id: "widget:headline", kind: "widget", label: "Texte d'accueil", customizable: false },
  { id: "widget:photo", kind: "widget", label: "Photo", customizable: false },
  { id: "widget:calendar", kind: "widget", label: "Calendrier", customizable: false },
  { id: "widget:cv-download", kind: "widget", label: "Bouton CV", customizable: false },
  { id: "widget:visitors", kind: "widget", label: "Visiteurs", customizable: false },
];

export const shortcutItemId = (shortcut: DesktopShortcut) => `shortcut:${shortcut.id}`;

/** Surcharges de l'admin indexées par id. */
export function useDesktopOverrides(): Map<string, DesktopItemOverride> {
  const items = useSettingsStore((s) => s.settings.desktop.items);
  return new Map(items.map((item) => [item.id, item]));
}

export function useDesktopShortcuts(): DesktopShortcut[] {
  return useSettingsStore((s) => s.settings.desktop.shortcuts);
}

/** Position définie dans l'admin (en % de la zone du bureau), ou null = emplacement par défaut. */
export function placement(override: DesktopItemOverride | undefined): { x: number; y: number } | null {
  if (!override || override.x === null || override.y === null) return null;
  return { x: Math.min(100, Math.max(0, override.x)), y: Math.min(100, Math.max(0, override.y)) };
}

/** Taille approximative (px) d'un élément, pour le garder entièrement visible sur les petits écrans. */
export type ItemSize = { w: number; h: number };
export const ICON_SIZE: ItemSize = { w: 120, h: 112 };

/**
 * Style absolu d'un élément placé par l'admin, à poser dans un calque `PLACED_LAYER` : x/y = coin haut-gauche en %
 * de la zone du bureau (API §6 bis), borné pour que l'élément ne sorte jamais de l'écran.
 */
export function placedStyle(position: { x: number; y: number }, size: ItemSize = ICON_SIZE): CSSProperties {
  return {
    position: "absolute",
    left: `max(0px, min(${position.x}%, calc(100% - ${size.w}px)))`,
    top: `max(0px, min(${position.y}%, calc(100% - ${size.h}px)))`,
  };
}

/** Calque couvrant la zone du bureau (sous la barre de menus) pour les éléments placés par l'admin. */
export const PLACED_LAYER = "pointer-events-none absolute inset-x-0 top-[28px] bottom-0 [&>*]:pointer-events-auto";

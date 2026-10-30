// Positions des éléments du Dock (icônes d'app, fenêtres réduites, Corbeille), lues par les fenêtres
// au moment de la réduction (animation vers le Dock).
const elements = new Map<string, HTMLElement>();

/** Clés : identifiant d'app (`projects`…), `minimized-<fenêtre>`, `trash`. */
export function registerDockIcon(key: string, element: HTMLElement | null): void {
  if (element) elements.set(key, element);
  else elements.delete(key);
}

export function getDockIconCenter(key: string): { x: number; y: number } | null {
  const element = elements.get(key);
  if (!element) return null;
  const rect = element.getBoundingClientRect();
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
}

/** Rectangle à l'écran d'un élément du Dock (ancrage des piles : dossier « Applications »). */
export function getDockIconRect(key: string): DOMRect | null {
  return elements.get(key)?.getBoundingClientRect() ?? null;
}

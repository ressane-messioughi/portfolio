import { createElement, lazy, useState, type ComponentType } from "react";

export type Preloadable<P extends object> = ComponentType<P> & { preload: () => Promise<unknown> };

/**
 * Comme `React.lazy`, avec `preload()`. Si le chunk est déjà chargé au premier rendu, le composant est rendu
 * directement, sans Suspense : React 19 retarde d'environ 300 ms l'affichage d'un contenu suspendu une fois un
 * fallback affiché, ce qui repoussait l'image LCP d'un lien profond (#/projets).
 * Le choix lazy / direct est figé au montage, pour ne jamais remonter le sous-arbre.
 */
export function preloadable<P extends object>(loader: () => Promise<ComponentType<P>>): Preloadable<P> {
  let loaded: ComponentType<P> | null = null;
  let pending: Promise<ComponentType<P>> | null = null;
  const load = async () => {
    const component = await loader();
    loaded = component;
    return component;
  };
  const preload = () => (pending ??= load());
  const Lazy = lazy(async () => ({ default: await preload() }));

  function PreloadableComponent(props: P) {
    const [Component] = useState<ComponentType<P>>(() => loaded ?? Lazy);
    return createElement(Component, props);
  }
  return Object.assign(PreloadableComponent, { preload });
}

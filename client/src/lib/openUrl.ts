import type { MouseEvent } from "react";
import { useWindowsStore } from "@/store/windows";

/** Suffixes des noms accessibles des liens (le nom commence toujours par le texte visible). */
export const NEW_TAB_HINT = "s'ouvre dans un nouvel onglet";
export const SAFARI_HINT = "s'ouvre dans Safari";

/** Attributs d'un lien `<a>` externe : nouvel onglet, sans accès à `window.opener` ni référent. */
export const EXTERNAL_LINK = { target: "_blank", rel: "noopener noreferrer" } as const;

const SAFARI_HOSTS = ["github.com", "www.github.com", "linkedin.com", "www.linkedin.com", "fr.linkedin.com"];

function parse(url: string): URL | null {
  try {
    return new URL(url, window.location.href);
  } catch {
    return null;
  }
}

/** v1.7 : les profils GitHub et LinkedIn s'ouvrent dans le Safari du bureau (pages construites par le site). */
export function opensInSafari(url: string): boolean {
  const parsed = parse(url);
  return parsed !== null && parsed.protocol === "https:" && SAFARI_HOSTS.includes(parsed.hostname);
}

export function linkHint(url: string): string {
  return opensInSafari(url) ? SAFARI_HINT : NEW_TAB_HINT;
}

/** « GitHub, s'ouvre dans un nouvel onglet ». */
export function newTabLabel(visible: string): string {
  return `${visible}, ${NEW_TAB_HINT}`;
}

/** Nom accessible d'un lien externe selon sa destination (Safari interne ou nouvel onglet). */
export function linkLabel(visible: string, url: string): string {
  return `${visible}, ${linkHint(url)}`;
}

/**
 * Ouvre une adresse : GitHub/LinkedIn (ou `inSafari`) dans l'app Safari, sinon dans un nouvel onglet.
 * Seuls http(s) et mailto sont acceptés.
 */
export function openUrl(url: string, options: { inSafari?: boolean } = {}): void {
  const parsed = parse(url);
  if (!parsed || !["http:", "https:", "mailto:"].includes(parsed.protocol)) return;
  if (parsed.protocol === "https:" && (options.inSafari || opensInSafari(parsed.href))) {
    useWindowsStore.getState().open("safari", [encodeURIComponent(parsed.href)]);
    return;
  }
  window.open(parsed.href, "_blank", "noopener,noreferrer");
}

/** Props d'un `<a>` externe : clic simple vers Safari pour GitHub/LinkedIn ; Cmd/Ctrl-clic = vrai nouvel onglet. */
export function externalLinkProps(url: string, visible: string) {
  return {
    href: url,
    ...EXTERNAL_LINK,
    "aria-label": linkLabel(visible, url),
    onClick: (event: MouseEvent<HTMLAnchorElement>) => {
      if (!opensInSafari(url) || event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
      event.preventDefault();
      openUrl(url);
    },
  };
}

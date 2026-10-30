import { cv } from "@/content/cv";

export type SafariSite = "start" | "github" | "linkedin" | "youtube" | "web";

const GITHUB_LOGIN = new URL(cv.links.github).pathname.split("/")[1]?.toLowerCase() ?? "";

/** Recherche (saisie qui n'est pas une adresse) : Bing, dont la page de résultats accepte l'intégration (§6 nonies). */
export function searchUrl(query: string): string {
  return `https://www.bing.com/search?q=${encodeURIComponent(query.trim())}`;
}

/** Saisie de la barre d'adresse → URL à ouvrir : adresse si elle en a la forme, sinon recherche. */
export function resolveInput(input: string): string | null {
  const value = input.trim();
  if (!value) return null;
  const scheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(value);
  const host =
    !/\s/.test(value) &&
    /^(localhost|[^\s/]+\.[a-z]{2,}|\[[0-9a-f:]+\]|\d{1,3}(\.\d{1,3}){3})(:\d+)?([/?#]|$)/i.test(value);
  return scheme || host ? normalizeAddress(value) : searchUrl(value);
}

const bareHost = (host: string) =>
  host
    .toLowerCase()
    .replace(/^\[|\]$/g, "")
    .replace(/\.$/, "")
    .replace(/^www\./, "");
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "0.0.0.0", "ressane.fr"]);

/**
 * Origine propre (jamais dans l'iframe : `allow-same-origin` deviendrait contournable) : même hôte que le portfolio
 * à `www.` près, localhost / boucle locale, ou l'apex de production.
 */
export function isOwnOrigin(url: string): boolean {
  try {
    const host = bareHost(new URL(url).hostname);
    return host === bareHost(window.location.hostname) || LOCAL_HOSTS.has(host) || host.endsWith(".localhost");
  } catch {
    return false;
  }
}

/** Normalise une saisie de la barre d'adresse (ajoute https:// si besoin). Renvoie null si vide ou invalide. */
export function normalizeAddress(input: string): string | null {
  const value = input.trim();
  if (!value) return null;
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(value) ? value : `https://${value}`);
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : null;
  } catch {
    return null;
  }
}

const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/;
const YOUTUBE_HOSTS = ["youtube.com", "m.youtube.com", "youtu.be", "youtube-nocookie.com"];

/**
 * Identifiant d'une vidéo YouTube (API §6 quinquies v1.8) : watch?v=, youtu.be/, shorts/,
 * et results?search_query=<une de ces URL>. Renvoie null pour toute autre page.
 */
export function youtubeId(url: string, depth = 0): string | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
  const parts = parsed.pathname.split("/").filter(Boolean);
  let id: string | null = null;
  if (host === "youtu.be") id = parts.length === 1 ? parts[0] : null;
  else if (host === "youtube.com" || host === "m.youtube.com") {
    if (parts[0] === "watch" && parts.length === 1) id = parsed.searchParams.get("v");
    else if (parts[0] === "shorts" && parts.length === 2) id = parts[1];
    else if (parts[0] === "results" && depth === 0) {
      const query = parsed.searchParams.get("search_query")?.trim() ?? "";
      return query ? youtubeId(/^https?:\/\//i.test(query) ? query : `https://${query}`, 1) : null;
    }
  }
  return id && YOUTUBE_ID.test(id) ? id : null;
}

export function isYoutubeHost(url: string): boolean {
  try {
    return YOUTUBE_HOSTS.includes(new URL(url).hostname.toLowerCase().replace(/^www\./, ""));
  } catch {
    return false;
  }
}

/**
 * Page affichée pour une adresse : pages spéciales construites par le portfolio (prioritaires, sans vérification),
 * sinon le vrai site (`web` : vérifié par /api/browser/check avant l'iframe).
 */
export function siteFor(url: string | null, linkedinVanity = "ressane-messioughi"): SafariSite {
  if (!url) return "start";
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return "web";
  }
  const host = parsed.hostname.replace(/^(www|fr)\./, "");
  const path = parsed.pathname.replace(/\/$/, "").toLowerCase();
  if (host === "github.com" && path.split("/").length === 2 && path.slice(1) === GITHUB_LOGIN) return "github";
  if (host === "linkedin.com" && path === `/in/${linkedinVanity.toLowerCase()}`) return "linkedin";
  if (youtubeId(url)) return "youtube";
  return "web";
}

/** Libellé du bouton d'ouverture externe : « Ouvrir sur github.com ». */
export function externalHost(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "le site";
  }
}

/** Titre d'onglet : titre de la page s'il est connu (texte brut), sinon nom du site, comme Safari. */
export function tabTitle(url: string | null, pageTitle?: string | null): string {
  if (!url) return "Page de démarrage";
  if (pageTitle) return pageTitle;
  const site = siteFor(url);
  if (site === "github") return "GitHub";
  if (site === "linkedin") return "LinkedIn";
  if (site === "youtube") return "YouTube";
  try {
    const parsed = new URL(url);
    const query = parsed.hostname.endsWith("bing.com") ? parsed.searchParams.get("q") : null;
    if (query) return `${query} - Recherche`;
  } catch {
    // adresse invalide : nom d'hôte ci-dessous
  }
  return externalHost(url);
}

export const FAVORITES = [
  { url: cv.links.github, title: "GitHub", subtitle: "Dépôts et projets", color: "#24292f", letter: "G" },
  { url: cv.links.linkedin, title: "LinkedIn", subtitle: "Parcours professionnel", color: "#0a66c2", letter: "in" },
  {
    url: "https://fr.wikipedia.org/wiki/Wikip%C3%A9dia:Accueil_principal",
    title: "Wikipédia",
    subtitle: "Encyclopédie libre",
    color: "#636466",
    letter: "W",
  },
  { url: "https://react.dev/", title: "React", subtitle: "Documentation", color: "#087ea4", letter: "R" },
];

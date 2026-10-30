/**
 * Routes publiques (R-04, API §6 undecies `PUBLIC_ROUTES`) : premier segment de hash accepté par le serveur.
 * Toute autre route (admin comprise) est ramenée à "/" avant envoi.
 */
const PUBLIC_ROUTES = new Set([
  "projets",
  "cv",
  "blog",
  "messages",
  "contact",
  "terminal",
  "safari",
  "quicktime",
  "musique",
  "jeux",
  "apercu",
  "a-propos",
  "confidentialite",
  "connexion",
  // v1.11 : Plans, Terre, Bras et main, Assistant, Notes.
  "plans",
  "terre",
  "bras-et-main",
  "assistant",
  "notes",
  // v1.12 : pages libres, Livre, Corbeille, Mémo vocal.
  "page",
  "livre",
  "corbeille",
  "memo-vocal",
]);
const SEGMENT = /^[a-z0-9-]{1,80}$/;

/** "/" ou "#/slug[/segment]" (regex R-04) ; slug hors liste blanche → "/". */
export function publicPath(slug: string | undefined, segment?: string): string {
  if (!slug || !PUBLIC_ROUTES.has(slug)) return "/";
  const sub = segment?.toLowerCase();
  return sub && SEGMENT.test(sub) ? `#/${slug}/${sub}` : `#/${slug}`;
}

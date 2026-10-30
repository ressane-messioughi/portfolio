/** Jetons d'arguments (API §6 quater v1.7.2). */
const TOKEN_RE = /\{(args|1|2)\}/g;

export const hasTokens = (text: string) => /\{(args|1|2)\}/.test(text);

function tokenValue(token: string, args: string[]): string {
  if (token === "args") return args.join(" ");
  return args[Number(token) - 1] ?? "";
}

/** Remplace les jetons dans une ligne de texte (texte brut). */
export function fillText(text: string, args: string[]): string {
  return text.replace(TOKEN_RE, (_, token: string) => tokenValue(token, args));
}

/**
 * Remplace les jetons dans une URL : `encodeURIComponent`, sauf jeton placé juste après `https://`
 * (inséré tel quel comme hôte/chemin). Renvoie null si le résultat n'est pas une URL https valide.
 */
export function fillUrl(url: string, args: string[]): string | null {
  const filled = url.replace(TOKEN_RE, (_match: string, token: string, offset: number) => {
    const value = tokenValue(token, args);
    return url.slice(0, offset).toLowerCase() === "https://" ? value : encodeURIComponent(value);
  });
  try {
    const parsed = new URL(filled);
    return parsed.protocol === "https:" && parsed.hostname ? parsed.href : null;
  } catch {
    return null;
  }
}

/** Règle U du contrat : `/uploads/…`, `/assets/…` ou `https://…`, 500 caractères au plus. */
export const isAllowedFileUrl = (url: string | null | undefined): url is string =>
  typeof url === "string" && url.length <= 500 && /^(\/uploads\/|\/assets\/|https:\/\/)/.test(url);

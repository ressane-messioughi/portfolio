/**
 * Recherche floue locale (maison, sans dépendance) : normalisation accents/casse, mots vides français retirés,
 * correspondance mot à mot tolérante (préfixe, distance d'édition), score F1 entre la question posée et
 * chaque formulation (question + variantes), bonus pour les tags.
 */
const STOP_WORDS = new Set(
  (
    "a ai as au aux avec c ca ce ces cet cette d de des du elle en es est et etes fait faire il ils j je l la le les leur " +
    "m ma me mes moi mon n ne nos notre nous on ou par pas pour qu que quel quelle quelles quels qui quoi s sa se ses " +
    "son sont sur t ta te tes toi ton tu un une vos votre vous y peux peut est-ce"
  ).split(" "),
);

export function normalize(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}+/gu, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function tokenize(text: string): string[] {
  const all = normalize(text).split(" ").filter(Boolean);
  const meaningful = all.filter((word) => word.length > 1 && !STOP_WORDS.has(word));
  return meaningful.length > 0 ? meaningful : all;
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const current = [i];
    for (let j = 1; j <= b.length; j++) {
      current[j] = Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    previous = current;
  }
  return previous[b.length];
}

export function wordSimilarity(a: string, b: string): number {
  if (a === b) return 1;
  if (Math.min(a.length, b.length) >= 4 && (a.startsWith(b) || b.startsWith(a))) return 0.85;
  const longest = Math.max(a.length, b.length);
  if (longest < 4) return 0;
  const similarity = 1 - levenshtein(a, b) / longest;
  return similarity >= 0.7 ? similarity : 0;
}

/** Part des mots de `from` retrouvés dans `to` (moyenne des meilleures similarités). */
function coverage(from: string[], to: string[]): number {
  if (from.length === 0 || to.length === 0) return 0;
  let total = 0;
  for (const word of from) total += Math.max(...to.map((other) => wordSimilarity(word, other)));
  return total / from.length;
}

export function phraseScore(query: string[], candidate: string[]): number {
  const recall = coverage(query, candidate);
  const precision = coverage(candidate, query);
  return recall + precision === 0 ? 0 : (2 * recall * precision) / (recall + precision);
}

export type Searchable = { question: string; variants: string[]; tags: string[] };
export type Match<T> = { item: T; score: number };

/** Classement décroissant ; score borné à 1. */
export function rank<T extends Searchable>(query: string, items: T[]): Match<T>[] {
  const tokens = tokenize(query);
  const normalized = normalize(query);
  if (tokens.length === 0) return [];
  return items
    .map((item) => {
      let best = 0;
      for (const phrase of [item.question, ...item.variants]) {
        if (normalize(phrase) === normalized) return { item, score: 1 };
        best = Math.max(best, phraseScore(tokens, tokenize(phrase)));
      }
      const tagHits = tokens.filter((word) =>
        item.tags.some((tag) => wordSimilarity(word, normalize(tag)) >= 0.85),
      ).length;
      return { item, score: Math.min(1, best + tagHits * 0.15) };
    })
    .filter((match) => match.score > 0)
    .sort((a, b) => b.score - a.score);
}

/** Au-dessus : réponse donnée ; entre SUGGEST et ANSWER : réponse par défaut + suggestions. */
export const ANSWER_THRESHOLD = 0.5;
export const SUGGEST_THRESHOLD = 0.25;

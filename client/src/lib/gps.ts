/**
 * Coordonnées GPS saisies dans le Terminal (API v1.11 §6 quattuordecies) — parseur linéaire (un seul passage,
 * aucune expression régulière à retour arrière), 200 caractères au plus :
 * - décimal : `45.764, 4.8357`, `45.764 4.8357`, `-33.86,151.21` ;
 * - DMS : `45°45'50"N 4°50'9"E` (′ ″ ’ ” acceptés, S/W = négatif, espaces souples, minutes et secondes facultatives).
 * Renvoie `null` si la saisie n'a pas la forme de coordonnées, `"invalid"` si elle en a la forme mais hors bornes.
 */
export type GpsPoint = { lat: number; lng: number };

const MAX_LENGTH = 200;
const DEG = new Set(["°", "º", "d"]);
const MIN = new Set(["'", "′", "’"]);
const SEC = new Set(['"', "″", "”"]);

type Token = { kind: "num"; value: number; text: string } | { kind: "sym"; value: string };

/** Découpe en nombres et symboles ; tout autre caractère invalide la saisie. */
function tokenize(input: string): Token[] | null {
  const tokens: Token[] = [];
  let i = 0;
  while (i < input.length) {
    const c = input[i];
    if (c === " " || c === "\t" || c === ",") {
      if (c === ",") tokens.push({ kind: "sym", value: "," });
      i += 1;
      continue;
    }
    if ((c >= "0" && c <= "9") || c === "-" || c === "+" || c === ".") {
      let j = i;
      if (input[j] === "-" || input[j] === "+") j += 1;
      let digits = 0;
      let dots = 0;
      while (j < input.length && ((input[j] >= "0" && input[j] <= "9") || input[j] === ".")) {
        if (input[j] === ".") dots += 1;
        else digits += 1;
        j += 1;
      }
      if (digits === 0 || dots > 1 || j - i > 20) return null;
      const text = input.slice(i, j);
      tokens.push({ kind: "num", value: Number(text), text });
      i = j;
      continue;
    }
    if (input.startsWith("''", i)) {
      tokens.push({ kind: "sym", value: '"' });
      i += 2;
      continue;
    }
    const upper = c.toUpperCase();
    if (upper === "N" || upper === "S" || upper === "E" || upper === "W" || upper === "O") {
      tokens.push({ kind: "sym", value: upper === "O" ? "W" : upper });
      i += 1;
      continue;
    }
    if (DEG.has(c)) tokens.push({ kind: "sym", value: "°" });
    else if (MIN.has(c)) tokens.push({ kind: "sym", value: "'" });
    else if (SEC.has(c)) tokens.push({ kind: "sym", value: '"' });
    else return null;
    i += 1;
  }
  return tokens;
}

/** Une coordonnée DMS à partir de `start` : degrés°, minutes', secondes", hémisphère. */
function readDms(tokens: Token[], start: number): { value: number; axis: "lat" | "lng"; next: number } | null {
  let i = start;
  const parts: number[] = [];
  const units = ["°", "'", '"'];
  while (i < tokens.length && parts.length < 3) {
    const token = tokens[i];
    if (token.kind !== "num" || token.value < 0) break;
    const unit = tokens[i + 1];
    if (!unit || unit.kind !== "sym" || unit.value !== units[parts.length]) break;
    parts.push(token.value);
    i += 2;
  }
  const hemisphere = tokens[i];
  if (parts.length === 0 || !hemisphere || hemisphere.kind !== "sym" || !"NSEW".includes(hemisphere.value)) return null;
  const [d, m = 0, s = 0] = parts;
  if (m >= 60 || s >= 60) return null;
  const sign = hemisphere.value === "S" || hemisphere.value === "W" ? -1 : 1;
  return {
    value: sign * (d + m / 60 + s / 3600),
    axis: hemisphere.value === "N" || hemisphere.value === "S" ? "lat" : "lng",
    next: i + 1,
  };
}

export function parseGps(raw: string): GpsPoint | "invalid" | null {
  const input = raw.trim();
  if (!input || input.length > MAX_LENGTH) return null;
  const tokens = tokenize(input);
  if (!tokens) return null;
  const numbers = tokens.filter((t) => t.kind === "num");
  const symbols = tokens.filter((t) => t.kind === "sym");
  let point: GpsPoint;
  // Décimal : exactement deux nombres, au plus une virgule entre eux.
  if (numbers.length === 2 && symbols.every((t) => t.value === ",") && symbols.length <= 1) {
    if (symbols.length === 1 && tokens[1]?.kind !== "sym") return null;
    point = { lat: numbers[0].value, lng: numbers[1].value };
  } else {
    const first = readDms(tokens, 0);
    if (!first) return null;
    let next = first.next;
    if (tokens[next]?.kind === "sym" && tokens[next].value === ",") next += 1;
    const second = readDms(tokens, next);
    if (!second || second.next !== tokens.length || first.axis === second.axis) return null;
    point = first.axis === "lat" ? { lat: first.value, lng: second.value } : { lat: second.value, lng: first.value };
  }
  if (!Number.isFinite(point.lat) || !Number.isFinite(point.lng)) return "invalid";
  if (point.lat < -90 || point.lat > 90 || point.lng < -180 || point.lng > 180) return "invalid";
  return point;
}

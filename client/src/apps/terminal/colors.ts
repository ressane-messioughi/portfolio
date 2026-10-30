/** Syntaxe de couleurs des lignes `print` (API §6 quater) : `{green}texte{/}`, sans imbrication. */
export const TERMINAL_COLORS = {
  green: "#30d158",
  red: "#ff6961",
  yellow: "#ffd60a",
  blue: "#6cb4ff",
  magenta: "#ff7ad9",
  cyan: "#5ee0f0",
  white: "#ffffff",
  gray: "#a1a1a6",
} as const;

export type TerminalStyle = keyof typeof TERMINAL_COLORS | "bold";

export type Segment = { text: string; style?: TerminalStyle; href?: string };

const TAG_RE = new RegExp(`\\{(${[...Object.keys(TERMINAL_COLORS), "bold"].join("|")})\\}(.*?)\\{/\\}`, "g");
const URL_RE = /(https:\/\/[^\s<>"'{}]+)/g;

function linkify(text: string, style?: TerminalStyle): Segment[] {
  const out: Segment[] = [];
  let last = 0;
  for (const match of text.matchAll(URL_RE)) {
    const index = match.index ?? 0;
    if (index > last) out.push({ text: text.slice(last, index), style });
    out.push({ text: match[0], style, href: match[0] });
    last = index + match[0].length;
  }
  if (last < text.length) out.push({ text: text.slice(last), style });
  return out;
}

/** Découpe une ligne en segments stylés. Balise inconnue ou non fermée : laissée telle quelle. Jamais de HTML. */
export function parseLine(line: string): Segment[] {
  const out: Segment[] = [];
  let last = 0;
  for (const match of line.matchAll(TAG_RE)) {
    const index = match.index ?? 0;
    if (index > last) out.push(...linkify(line.slice(last, index)));
    out.push(...linkify(match[2], match[1] as TerminalStyle));
    last = index + match[0].length;
  }
  if (last < line.length) out.push(...linkify(line.slice(last)));
  return out;
}

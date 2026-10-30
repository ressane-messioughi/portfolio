// Modèle de blocs partagé (API v1.12 §6 quindecies) : JSON strict, jamais de HTML. Rendu par composants React.

export type Mark = { type: "bold" | "italic" | "underline" | "strike" | "code" } | { type: "link"; href: string };
export type Inline = { text: string; marks?: Mark[] };
export type Align = "left" | "center" | "right";
export type Width = "narrow" | "normal" | "wide" | "full";
export type Background =
  | { kind: "none" }
  | { kind: "color"; color: "gray" | "accent" | "dark" | "light" }
  | { kind: "image"; url: string; dim: number };
export type BlockBase = { id: string; align?: Align; width?: Width; background?: Background };
export type MediaItem = { url: string; alt: string; caption: string | null };

export type BlockBody =
  | { type: "paragraph"; content: Inline[] }
  | { type: "heading"; level: 2 | 3 | 4; content: Inline[] }
  | { type: "list"; ordered: boolean; items: Inline[][] }
  | { type: "quote"; content: Inline[]; cite: string | null }
  | { type: "code"; language: string | null; code: string }
  | { type: "image"; url: string; alt: string; caption: string | null }
  | { type: "gallery"; layout: "grid" | "carousel" | "masonry"; columns: 2 | 3 | 4; images: MediaItem[] }
  | {
      type: "video";
      source: { kind: "upload"; url: string; posterUrl: string | null } | { kind: "youtube"; videoId: string };
      caption: string | null;
    }
  | { type: "divider"; style: "line" | "dots" | "space" }
  | { type: "spacer"; size: "sm" | "md" | "lg" | "xl" }
  | { type: "columns"; ratio: "1-1" | "1-2" | "2-1" | "1-1-1" | "1-1-1-1"; columns: Block[][] }
  | { type: "cta"; label: string; href: string; style: "primary" | "secondary"; newTab: boolean };

export type Block = BlockBase & BlockBody;
export type BlockType = Block["type"];

/** Règle URL du contrat : https, mailto, chemin interne (pas `//`) ou route `#/…`. */
export function isSafeHref(href: string): boolean {
  // eslint-disable-next-line no-control-regex -- caractères de contrôle refusés (R-53)
  if (href.length > 500 || /[\u0000-\u001f\\]/.test(href)) return false;
  if (/^https:\/\/[^\s]+$/i.test(href) || /^mailto:[^\s]+$/i.test(href)) return true;
  if (!(href.startsWith("#/") || (href.startsWith("/") && !href.startsWith("//")))) return false;
  // R-53 : un lien interne n'est suivi que s'il reste sur l'origine du site.
  try {
    const origin = typeof window === "undefined" ? "https://ressane.fr" : window.location.origin;
    return new URL(href, origin).origin === origin;
  } catch {
    return false;
  }
}

/** Médias du contrat (R-54) : `/uploads/…` ou `/assets/…` uniquement. */
export const isMediaUrl = (url: string) =>
  url.length <= 500 &&
  /^\/(uploads|assets)\/[A-Za-z0-9._/-]+$/.test(url) &&
  !url.includes("//") &&
  !url.split("/").some((segment) => segment === "." || segment === "..");

/** Lien externe → nouvel onglet `noopener noreferrer`. */
export const isExternalHref = (href: string) => /^(https:|mailto:)/i.test(href);

/** Texte brut d'une liste d'Inline (temps de lecture, extrait, table des matières). */
export const inlineText = (content: Inline[]) => content.map((part) => part.text).join("");

/** Texte de tout le document (colonnes comprises), pour le temps de lecture. */
export function blocksText(blocks: Block[]): string {
  return blocks
    .map((block) => {
      switch (block.type) {
        case "paragraph":
        case "heading":
        case "quote":
          return inlineText(block.content);
        case "list":
          return block.items.map(inlineText).join(" ");
        case "code":
          return block.code;
        case "columns":
          return block.columns.map(blocksText).join(" ");
        default:
          return "";
      }
    })
    .join(" ");
}

/** Identifiant de bloc conforme (`^[a-z0-9-]{1,40}$`). */
export const newBlockId = () => `b-${Math.random().toString(36).slice(2, 10)}`;

/** Ancre d'un titre (table des matières) : stable, dérivée de l'id du bloc. */
export const headingAnchor = (id: string) => `h-${id}`;

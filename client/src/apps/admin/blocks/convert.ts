import type { JSONContent } from "@tiptap/react";
import { isMediaUrl, isSafeHref, newBlockId, type Block, type BlockType, type Inline, type Mark } from "@/api/blocks";

const SIMPLE_MARKS = new Set(["bold", "italic", "underline", "strike", "code"]);

/** Paragraphe Tiptap → `Inline[]` du contrat (marques connues seulement, liens filtrés, sauts de ligne gardés). */
export function toInlines(doc: JSONContent): Inline[] {
  const out: Inline[] = [];
  const paragraphs = doc.content ?? [];
  paragraphs.forEach((paragraph, index) => {
    if (index > 0) out.push({ text: "\n" });
    for (const node of paragraph.content ?? []) {
      if (node.type === "hardBreak") {
        out.push({ text: "\n" });
        continue;
      }
      if (node.type !== "text" || !node.text) continue;
      const marks: Mark[] = [];
      for (const mark of node.marks ?? []) {
        if (SIMPLE_MARKS.has(mark.type)) marks.push({ type: mark.type as "bold" });
        else if (mark.type === "link" && typeof mark.attrs?.href === "string" && isSafeHref(mark.attrs.href))
          marks.push({ type: "link", href: mark.attrs.href });
      }
      out.push(marks.length ? { text: node.text, marks: marks.slice(0, 6) } : { text: node.text });
    }
  });
  // Fusion des segments voisins aux marques identiques (document plus compact).
  return out.reduce<Inline[]>((acc, part) => {
    const last = acc.at(-1);
    if (last && JSON.stringify(last.marks ?? []) === JSON.stringify(part.marks ?? [])) last.text += part.text;
    else acc.push({ ...part });
    return acc;
  }, []);
}

/** `Inline[]` → document Tiptap d'un seul paragraphe (« \n » → saut de ligne). */
export function toDoc(content: Inline[]): JSONContent {
  const nodes: JSONContent[] = [];
  for (const part of content) {
    const marks = (part.marks ?? []).map((mark) =>
      mark.type === "link" ? { type: "link", attrs: { href: mark.href } } : { type: mark.type },
    );
    part.text.split("\n").forEach((piece, index) => {
      if (index > 0) nodes.push({ type: "hardBreak" });
      if (piece) nodes.push({ type: "text", text: piece, ...(marks.length ? { marks } : {}) });
    });
  }
  return { type: "doc", content: [{ type: "paragraph", content: nodes }] };
}

export const plain = (content: Inline[]) => content.map((p) => p.text).join("");

/** Bloc neuf d'un type donné, avec des valeurs par défaut valides pour le contrat. */
export function createBlock(type: BlockType): Block {
  const id = newBlockId();
  switch (type) {
    case "paragraph":
      return { id, type, content: [] };
    case "heading":
      return { id, type, level: 2, content: [] };
    case "list":
      return { id, type, ordered: false, items: [[]] };
    case "quote":
      return { id, type, content: [], cite: null };
    case "code":
      return { id, type, language: null, code: "" };
    case "image":
      return { id, type, url: "", alt: "", caption: null };
    case "gallery":
      return { id, type, layout: "grid", columns: 3, images: [] };
    case "video":
      return { id, type, source: { kind: "youtube", videoId: "" }, caption: null };
    case "divider":
      return { id, type, style: "line" };
    case "spacer":
      return { id, type, size: "md" };
    case "columns":
      return { id, type, ratio: "1-1", columns: [[createBlock("paragraph")], [createBlock("paragraph")]] };
    case "cta":
      return { id, type, label: "Accéder au site", href: "https://", style: "primary", newTab: true };
  }
}

/** Copie profonde avec de nouveaux identifiants (Dupliquer). */
export function cloneBlock(block: Block): Block {
  const copy = structuredClone(block);
  copy.id = newBlockId();
  if (copy.type === "columns") copy.columns = copy.columns.map((column) => column.map(cloneBlock));
  return copy;
}

/** Nombre total de blocs (colonnes comprises) : plafond du contrat (300). */
export const countBlocks = (blocks: Block[]): number =>
  blocks.reduce((n, b) => n + 1 + (b.type === "columns" ? b.columns.reduce((m, c) => m + countBlocks(c), 0) : 0), 0);

/** Identifiant YouTube (11 caractères) depuis une URL ou un id brut ; jamais d'URL stockée. */
export function youtubeId(input: string): string | null {
  const value = input.trim();
  if (/^[A-Za-z0-9_-]{11}$/.test(value)) return value;
  try {
    const url = new URL(value);
    const host = url.hostname.replace(/^www\.|^m\./, "");
    const id =
      host === "youtu.be"
        ? url.pathname.slice(1)
        : (url.searchParams.get("v") ?? url.pathname.match(/\/(?:embed|shorts|live)\/([^/?]+)/)?.[1] ?? "");
    return /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null;
  } catch {
    return null;
  }
}

/** Médias du contrat : `/uploads/…` ou `/assets/…` uniquement. */
export const isMediaPath = isMediaUrl;

/** Erreurs bloquantes avant enregistrement (le serveur reste la référence). */
export function validateBlocks(blocks: Block[]): string | null {
  if (countBlocks(blocks) > 300) return "300 blocs maximum.";
  for (const block of blocks) {
    if (block.type === "image" && !isMediaPath(block.url)) return "Une image n'a pas de fichier.";
    if (block.type === "gallery" && block.images.length === 0) return "Une galerie est vide.";
    if (block.type === "video" && block.source.kind === "youtube" && !/^[A-Za-z0-9_-]{11}$/.test(block.source.videoId))
      return "Une vidéo YouTube n'a pas d'identifiant valide.";
    if (block.type === "video" && block.source.kind === "upload" && !isMediaPath(block.source.url))
      return "Une vidéo n'a pas de fichier.";
    if (block.type === "cta" && (!block.label.trim() || !isSafeHref(block.href)))
      return "Un bouton a un libellé vide ou un lien non autorisé (https, mailto, /chemin ou #/route).";
    if (block.type === "columns") {
      const nested = validateBlocks(block.columns.flat());
      if (nested) return nested;
    }
  }
  return null;
}

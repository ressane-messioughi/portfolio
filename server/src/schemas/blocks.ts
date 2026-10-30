import { z } from "zod";
import { normalizeSitePath } from "./common.js";

// API v1.12 §6 quindecies — modèle de blocs partagé (blog, pages). JSON strict : clé inconnue → 400, jamais de HTML.

export const MAX_BLOCKS = 300;
export const MAX_BLOCK_MEDIA = 300;
export const MAX_BLOCKS_BYTES = 512 * 1024;
export const BLOCK_ID_PATTERN = /^[a-z0-9-]{1,40}$/;

const URL_MAX = 500;

/** R-54 : `^/(uploads|assets)/[A-Za-z0-9._/-]+$`, sans `..` ni segment vide ou "." (aucune URL externe, aucun `%`). */
export const MEDIA_URL_PATTERN = /^\/(uploads|assets)\/[A-Za-z0-9._/-]+$/;
export function isMediaUrl(value: string): boolean {
  return (
    value.length <= URL_MAX &&
    MEDIA_URL_PATTERN.test(value) &&
    !value.includes("..") &&
    !value.includes("//") &&
    !value.split("/").some((seg) => seg === ".") &&
    normalizeSitePath(value) === value
  );
}
export const mediaUrl = z
  .string({ error: "Chemin /uploads/… ou /assets/… attendu." })
  .trim()
  .min(1, { error: "Chemin /uploads/… ou /assets/… attendu." })
  .max(URL_MAX, { error: `Au plus ${URL_MAX} caractères.` })
  .refine(isMediaUrl, { error: "Chemin /uploads/… ou /assets/… attendu (lettres, chiffres, . _ / - ; aucune URL externe)." });
export const nullableMediaUrl = mediaUrl.nullable();

/**
 * Règle URL des liens et CTA : `https:` (URL valide), `mailto:`, chemin interne `/…` (pas `//` ni `\`) ou route `#/…`.
 * Tout le reste (`javascript:`, `data:`, `http:`…) est refusé.
 */
export const UNSAFE_URL_CHARS = /[\\\u0000-\u0020\u007f\u200e\u200f\u202a-\u202e\u2066-\u2069]/;
export function isSafeLinkHref(value: string): boolean {
  if (value.length === 0 || value.length > URL_MAX) return false;
  // R-53 : ni `\`, ni espace, ni caractère de contrôle, ni caractère bidi (contournements de schéma, usurpation).
  if (UNSAFE_URL_CHARS.test(value)) return false;
  if (value.startsWith("#/")) return true;
  if (value.startsWith("/")) return !value.startsWith("//");
  const lower = value.toLowerCase();
  if (lower.startsWith("mailto:")) return value.length > "mailto:".length;
  if (!lower.startsWith("https:")) return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname !== "" && url.username === "" && url.password === "";
  } catch {
    return false;
  }
}

export const linkHref = z
  .string({ error: "Lien attendu." })
  .trim()
  .max(URL_MAX, { error: `Au plus ${URL_MAX} caractères.` })
  .refine(isSafeLinkHref, { error: "Lien attendu : https://…, mailto:…, chemin interne /… ou route #/…." });

const bool = z.boolean({ error: "Booléen attendu (true ou false)." });
const plain = (min: number, max: number) =>
  z
    .string({ error: "Texte attendu." })
    .trim()
    .min(min, { error: min === 1 ? "Ce champ est obligatoire." : `Au moins ${min} caractères.` })
    .max(max, { error: `Au plus ${max} caractères.` });
/** "" → null. */
const nullablePlain = (max: number) =>
  z
    .string({ error: "Texte ou null attendu." })
    .trim()
    .max(max, { error: `Au plus ${max} caractères.` })
    .transform((v) => (v === "" ? null : v))
    .nullable();

const simpleMark = z.strictObject({
  type: z.enum(["bold", "italic", "underline", "strike", "code"], { error: "Mise en forme inconnue." }),
});
const linkMark = z.strictObject({ type: z.literal("link"), href: linkHref });
const mark = z.discriminatedUnion("type", [simpleMark, linkMark], { error: "Mise en forme inconnue." });

/** Texte NON trimé (les espaces entre segments comptent). */
export const inline = z.strictObject({
  text: z.string({ error: "Texte attendu." }).max(5000, { error: "Au plus 5000 caractères." }),
  marks: z
    .array(mark, { error: "Liste de mises en forme attendue." })
    .max(6, { error: "Au plus 6 mises en forme." })
    .refine((marks) => new Set(marks.map((m) => m.type)).size === marks.length, { error: "Chaque mise en forme ne peut apparaître qu'une fois." })
    .optional(),
});
export type Inline = z.infer<typeof inline>;
const inlines = (max: number) =>
  z.array(inline, { error: "Liste de segments de texte attendue." }).max(max, { error: `Au plus ${max} segments.` });

const background = z.discriminatedUnion(
  "kind",
  [
    z.strictObject({ kind: z.literal("none") }),
    z.strictObject({ kind: z.literal("color"), color: z.enum(["gray", "accent", "dark", "light"], { error: "Couleur attendue : gray, accent, dark ou light." }) }),
    z.strictObject({
      kind: z.literal("image"),
      url: mediaUrl,
      dim: z.number({ error: "Nombre attendu (0 à 0,8)." }).min(0, { error: "Valeur entre 0 et 0,8." }).max(0.8, { error: "Valeur entre 0 et 0,8." }),
    }),
  ],
  { error: "Fond attendu : none, color ou image." },
);

const base = {
  id: z.string({ error: "Identifiant de bloc attendu." }).regex(BLOCK_ID_PATTERN, { error: "Identifiant de bloc invalide (a-z, 0-9, -, 40 au plus)." }),
  align: z.enum(["left", "center", "right"], { error: "Alignement attendu : left, center ou right." }).optional(),
  width: z.enum(["narrow", "normal", "wide", "full"], { error: "Largeur attendue : narrow, normal, wide ou full." }).optional(),
  background: background.optional(),
};

const imageItem = z.strictObject({ url: mediaUrl, alt: plain(0, 300), caption: nullablePlain(300) });

const leafVariants = [
  z.strictObject({ ...base, type: z.literal("paragraph"), content: inlines(200) }),
  z.strictObject({
    ...base,
    type: z.literal("heading"),
    level: z.literal([2, 3, 4], { error: "Niveau attendu : 2, 3 ou 4." }),
    content: inlines(200),
  }),
  z.strictObject({
    ...base,
    type: z.literal("list"),
    ordered: bool,
    items: z.array(inlines(200), { error: "Liste d'éléments attendue." }).max(100, { error: "Au plus 100 éléments." }),
  }),
  z.strictObject({ ...base, type: z.literal("quote"), content: inlines(200), cite: nullablePlain(200) }),
  z.strictObject({
    ...base,
    type: z.literal("code"),
    language: z
      .string({ error: "Langage ou null attendu." })
      .trim()
      .regex(/^[a-z0-9+#-]{1,20}$/, { error: "Langage invalide (a-z, 0-9, +, #, -, 20 au plus)." })
      .nullable(),
    code: z.string({ error: "Code attendu." }).max(20000, { error: "Au plus 20000 caractères." }),
  }),
  z.strictObject({ ...base, type: z.literal("image"), ...imageItem.shape }),
  z.strictObject({
    ...base,
    type: z.literal("gallery"),
    layout: z.enum(["grid", "carousel", "masonry"], { error: "Disposition attendue : grid, carousel ou masonry." }),
    columns: z.literal([2, 3, 4], { error: "Nombre de colonnes attendu : 2, 3 ou 4." }),
    images: z
      .array(imageItem, { error: "Liste d'images attendue." })
      .min(1, { error: "Au moins une image." })
      .max(60, { error: "Au plus 60 images." }),
  }),
  z.strictObject({
    ...base,
    type: z.literal("video"),
    source: z.discriminatedUnion(
      "kind",
      [
        z.strictObject({ kind: z.literal("upload"), url: mediaUrl, posterUrl: nullableMediaUrl }),
        z.strictObject({
          kind: z.literal("youtube"),
          videoId: z.string({ error: "Identifiant YouTube attendu." }).regex(/^[A-Za-z0-9_-]{11}$/, { error: "Identifiant YouTube invalide (11 caractères)." }),
        }),
      ],
      { error: "Source attendue : upload ou youtube." },
    ),
    caption: nullablePlain(300),
  }),
  z.strictObject({ ...base, type: z.literal("divider"), style: z.enum(["line", "dots", "space"], { error: "Style attendu : line, dots ou space." }) }),
  z.strictObject({ ...base, type: z.literal("spacer"), size: z.enum(["sm", "md", "lg", "xl"], { error: "Taille attendue : sm, md, lg ou xl." }) }),
  z.strictObject({
    ...base,
    type: z.literal("cta"),
    label: plain(1, 60),
    href: linkHref,
    style: z.enum(["primary", "secondary"], { error: "Style attendu : primary ou secondary." }),
    newTab: bool,
  }),
] as const;

/** Bloc autorisé dans une colonne (pas de `columns` imbriqué : profondeur 1). */
const leafBlock = z.discriminatedUnion("type", [...leafVariants], {
  error: "Type de bloc invalide (les colonnes ne peuvent pas contenir de colonnes).",
});
export type LeafBlock = z.infer<typeof leafBlock>;

const COLUMN_RATIOS = { "1-1": 2, "1-2": 2, "2-1": 2, "1-1-1": 3, "1-1-1-1": 4 } as const;

const columnsBlock = z.strictObject({
  ...base,
  type: z.literal("columns"),
  ratio: z.enum(Object.keys(COLUMN_RATIOS) as [keyof typeof COLUMN_RATIOS], { error: "Ratio attendu : 1-1, 1-2, 2-1, 1-1-1 ou 1-1-1-1." }),
  columns: z
    .array(z.array(leafBlock, { error: "Liste de blocs attendue." }).max(MAX_BLOCKS, { error: `Au plus ${MAX_BLOCKS} blocs.` }), {
      error: "Liste de colonnes attendue.",
    })
    .max(4, { error: "Au plus 4 colonnes." }),
});

const block = z.discriminatedUnion("type", [...leafVariants, columnsBlock], { error: "Type de bloc inconnu." });
export type Block = z.infer<typeof block>;

/** Tous les blocs (colonnes comprises), dans l'ordre du document. */
function* walk(blocks: Block[]): Generator<Block> {
  for (const b of blocks) {
    yield b;
    if (b.type === "columns") for (const col of b.columns) yield* col;
  }
}

/** Toutes les `MediaUrl` référencées (images, galeries, vidéos et affiches, fonds). */
export function blockMediaUrls(blocks: Block[]): string[] {
  const urls: string[] = [];
  for (const b of walk(blocks)) {
    if (b.background?.kind === "image") urls.push(b.background.url);
    if (b.type === "image") urls.push(b.url);
    else if (b.type === "gallery") urls.push(...b.images.map((i) => i.url));
    else if (b.type === "video" && b.source.kind === "upload") {
      urls.push(b.source.url);
      if (b.source.posterUrl) urls.push(b.source.posterUrl);
    }
  }
  return urls;
}

/** R-57 : plafond de médias de l'objet complet (blocs + couverture, icône…). */
export function mediaCapIssue(blocks: Block[] | null, extras: (string | null | undefined)[]): { path: string; message: string } | null {
  const n = (blocks ? blockMediaUrls(blocks).length : 0) + extras.filter(Boolean).length;
  return n > MAX_BLOCK_MEDIA ? { path: "blocks", message: `Au plus ${MAX_BLOCK_MEDIA} médias référencés.` } : null;
}

const inlineText = (content: Inline[]): string => content.map((i) => i.text).join("");

/** Texte brut des blocs (Inline concaténés, code compris) : extrait et temps de lecture. */
export function blocksPlainText(blocks: Block[]): string {
  const parts: string[] = [];
  for (const b of walk(blocks)) {
    switch (b.type) {
      case "paragraph":
      case "heading":
        parts.push(inlineText(b.content));
        break;
      case "quote":
        parts.push(inlineText(b.content));
        if (b.cite) parts.push(b.cite);
        break;
      case "list":
        parts.push(...b.items.map(inlineText));
        break;
      case "code":
        parts.push(b.code);
        break;
      case "image":
        if (b.caption) parts.push(b.caption);
        break;
      case "gallery":
        parts.push(...b.images.flatMap((i) => (i.caption ? [i.caption] : [])));
        break;
      case "video":
        if (b.caption) parts.push(b.caption);
        break;
      case "cta":
        parts.push(b.label);
        break;
      default:
        break;
    }
  }
  return parts.join(" ").replace(/\s+/g, " ").trim();
}

/** Document complet : ids uniques, colonnes = ratio, plafonds 300 blocs / 300 médias / 512 Ko (`path` "blocks"). */
export const blocksDocument = z
  .array(block, { error: "Liste de blocs attendue." })
  .max(MAX_BLOCKS, { error: `Au plus ${MAX_BLOCKS} blocs.` })
  .superRefine((blocks, ctx) => {
    const seen = new Set<string>();
    let count = 0;
    blocks.forEach((b, i) => {
      if (b.type === "columns" && b.columns.length !== COLUMN_RATIOS[b.ratio]) {
        ctx.addIssue({ code: "custom", path: [i, "columns"], message: `Le ratio ${b.ratio} attend ${COLUMN_RATIOS[b.ratio]} colonnes.` });
      }
    });
    for (const b of walk(blocks)) {
      count += 1;
      if (seen.has(b.id)) ctx.addIssue({ code: "custom", path: [], message: `Identifiant de bloc en double : « ${b.id} ».` });
      seen.add(b.id);
    }
    if (count > MAX_BLOCKS) ctx.addIssue({ code: "custom", path: [], message: `Au plus ${MAX_BLOCKS} blocs au total (colonnes comprises).` });
    if (blockMediaUrls(blocks).length > MAX_BLOCK_MEDIA) {
      ctx.addIssue({ code: "custom", path: [], message: `Au plus ${MAX_BLOCK_MEDIA} médias référencés.` });
    }
    if (Buffer.byteLength(JSON.stringify(blocks), "utf8") > MAX_BLOCKS_BYTES) {
      ctx.addIssue({ code: "custom", path: [], message: "Document trop volumineux (512 Ko maximum)." });
    }
  });

/** Lecture tolérante d'une colonne JSON stockée (déjà validée à l'écriture) : tableau ou []. */
export function parseStoredBlocks(json: string | null): Block[] {
  if (json === null) return [];
  try {
    const value: unknown = JSON.parse(json);
    return Array.isArray(value) ? (value as Block[]) : [];
  } catch {
    return [];
  }
}

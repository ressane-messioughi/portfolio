import { z } from "zod";
import { AT_LEAST_ONE_FIELD, atLeastOneField, lineText, nullableIsoDateTime, nullableText, slug } from "./common.js";
import { BLOCK_ID_PATTERN, nullableMediaUrl } from "./blocks.js";
import { postStatus } from "./blog.js";

// API v1.12 §6 quindecies — Livre (albums → planches → cases → bulles, coordonnées en %).

export const MAX_COMICS = 30;
export const MAX_COMICS_MESSAGE = `Nombre maximal d'albums atteint (${MAX_COMICS}).`;
export const MAX_COMIC_PAGES = 300;
export const MAX_PANELS = 16;
export const MAX_BUBBLES = 12;

const id = z.string({ error: "Identifiant attendu." }).regex(BLOCK_ID_PATTERN, { error: "Identifiant invalide (a-z, 0-9, -, 40 au plus)." });
const percent = z
  .number({ error: "Nombre attendu (0 à 100)." })
  .refine(Number.isFinite, { error: "Nombre fini attendu." })
  .min(0, { error: "Valeur entre 0 et 100." })
  .max(100, { error: "Valeur entre 0 et 100." });
const rect = { x: percent, y: percent, w: percent, h: percent };

type Rect = { x: number; y: number; w: number; h: number };
/** x + w ≤ 100 et y + h ≤ 100 (tolérance d'arrondi flottant). */
const insideFrame = (r: Rect, ctx: z.RefinementCtx) => {
  if (r.x + r.w > 100 + 1e-9) ctx.addIssue({ code: "custom", path: ["w"], message: "x + w doit être ≤ 100." });
  if (r.y + r.h > 100 + 1e-9) ctx.addIssue({ code: "custom", path: ["h"], message: "y + h doit être ≤ 100." });
};
const uniqueIds = <T extends { id: string }>(list: T[], ctx: z.RefinementCtx) => {
  const seen = new Set<string>();
  list.forEach((item, i) => {
    if (seen.has(item.id)) ctx.addIssue({ code: "custom", path: [i, "id"], message: `Identifiant en double : « ${item.id} ».` });
    seen.add(item.id);
  });
};

const bubble = z
  .strictObject({
    id,
    kind: z.enum(["speech", "thought", "caption", "shout"], { error: "Type de bulle attendu : speech, thought, caption ou shout." }),
    ...rect,
    text: z.string({ error: "Texte attendu." }).trim().min(1, { error: "Ce champ est obligatoire." }).max(500, { error: "Au plus 500 caractères." }),
    tail: z.enum(["none", "bottom-left", "bottom-right", "top-left", "top-right", "left", "right"], { error: "Pointe de bulle inconnue." }),
    fontSize: z.enum(["sm", "md", "lg"], { error: "Taille attendue : sm, md ou lg." }),
  })
  .superRefine(insideFrame);

const panel = z
  .strictObject({
    id,
    ...rect,
    imageUrl: nullableMediaUrl,
    fit: z.enum(["cover", "contain"], { error: "Cadrage attendu : cover ou contain." }),
    focalX: percent,
    focalY: percent,
    background: z.enum(["white", "black", "paper"], { error: "Fond attendu : white, black ou paper." }),
    bubbles: z.array(bubble, { error: "Liste de bulles attendue." }).max(MAX_BUBBLES, { error: `Au plus ${MAX_BUBBLES} bulles.` }).superRefine(uniqueIds),
  })
  .superRefine(insideFrame);

const comicPage = z.strictObject({
  id,
  aspect: z.enum(["portrait", "landscape", "square"], { error: "Format attendu : portrait, landscape ou square." }),
  template: z.string({ error: "Gabarit ou null attendu." }).trim().max(40, { error: "Au plus 40 caractères." }).transform((v) => (v === "" ? null : v)).nullable(),
  panels: z.array(panel, { error: "Liste de cases attendue." }).max(MAX_PANELS, { error: `Au plus ${MAX_PANELS} cases.` }).superRefine(uniqueIds),
});
export type ComicPage = z.infer<typeof comicPage>;

export const comicPages = z
  .array(comicPage, { error: "Liste de planches attendue." })
  .max(MAX_COMIC_PAGES, { error: `Au plus ${MAX_COMIC_PAGES} planches par album.` })
  .superRefine(uniqueIds);

const comicFields = {
  title: lineText(1, 200),
  slug,
  description: nullableText(1000),
  coverUrl: nullableMediaUrl,
  status: postStatus,
  readingDirection: z.enum(["ltr", "rtl"], { error: "Sens de lecture attendu : ltr ou rtl." }),
  pages: comicPages,
  publishedAt: nullableIsoDateTime,
};

// v1.12 : corps stricts (clé inconnue → 400), comme les planches.
export const createComicBody = z.strictObject({
  title: comicFields.title,
  slug: comicFields.slug.optional(),
  description: comicFields.description.default(null),
  coverUrl: comicFields.coverUrl.default(null),
  status: comicFields.status.default("draft"),
  readingDirection: comicFields.readingDirection.default("ltr"),
  pages: comicFields.pages, // requis ([] admis)
  publishedAt: comicFields.publishedAt.default(null),
});
export type CreateComicInput = z.infer<typeof createComicBody>;

/** `pages` remplacé entièrement si fourni. */
export const updateComicBody = z.strictObject(comicFields).partial().refine(atLeastOneField, AT_LEAST_ONE_FIELD);
export type UpdateComicInput = z.infer<typeof updateComicBody>;

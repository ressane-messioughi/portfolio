import { z } from "zod";
import { AT_LEAST_ONE_FIELD, atLeastOneField, lineText, nullableIsoDateTime, nullableText, slug } from "./common.js";
import { blocksDocument, nullableMediaUrl } from "./blocks.js";
import { postStatus } from "./blog.js";

// API v1.12 §6 quindecies — pages libres en blocs.

export const MAX_PAGES = 50;
export const MAX_PAGES_MESSAGE = `Nombre maximal de pages atteint (${MAX_PAGES}).`;

const pageFields = {
  title: lineText(1, 200),
  slug,
  description: nullableText(300),
  coverImage: nullableMediaUrl,
  blocks: blocksDocument,
  status: postStatus,
  showInDock: z.boolean({ error: "Booléen attendu (true ou false)." }),
  icon: nullableMediaUrl,
  publishedAt: nullableIsoDateTime,
};

// v1.12 : corps stricts (clé inconnue → 400), comme le modèle de blocs ; `blocks` requis à la création.
export const createPageBody = z.strictObject({
  title: pageFields.title,
  slug: pageFields.slug.optional(),
  description: pageFields.description.default(null),
  coverImage: pageFields.coverImage.default(null),
  blocks: pageFields.blocks,
  status: pageFields.status.default("draft"),
  showInDock: pageFields.showInDock.default(false),
  icon: pageFields.icon.default(null),
  publishedAt: pageFields.publishedAt.default(null),
});
export type CreatePageInput = z.infer<typeof createPageBody>;

export const updatePageBody = z.strictObject(pageFields).partial().refine(atLeastOneField, AT_LEAST_ONE_FIELD);
export type UpdatePageInput = z.infer<typeof updatePageBody>;

import { z } from "zod";
import {
  AT_LEAST_ONE_FIELD,
  atLeastOneField,
  nullableImageRef,
  nullableIsoDateTime,
  nullableText,
  pagination,
  searchQuery,
  slug,
  text,
  uniqueStrings,
} from "./common.js";
import { blocksDocument } from "./blocks.js";

export const postStatus = z.enum(["draft", "published"], { error: "Statut attendu : draft ou published." });
export type PostStatus = z.infer<typeof postStatus>;
/** v1.12 : `markdown` (défaut, articles existants) ou `blocks`. */
export const postFormat = z.enum(["markdown", "blocks"], { error: "Format attendu : markdown ou blocks." });
export type PostFormat = z.infer<typeof postFormat>;
export const CONTENT_REQUIRED = "Ce champ est obligatoire.";
export const BLOCKS_REQUIRED = "Au moins un bloc est requis (format blocks).";

const postFields = {
  title: text(1, 200),
  slug,
  excerpt: nullableText(300),
  // v1.12 : requis non vide seulement si format = markdown (vérifié après fusion) ; "" accepté sinon.
  content: z.string({ error: "Texte attendu." }).trim().max(100000, { error: "Au plus 100000 caractères." }),
  format: postFormat,
  blocks: blocksDocument.nullable(),
  coverImage: nullableImageRef,
  tags: uniqueStrings({ maxItems: 10, min: 1, max: 30, lowercase: true }),
  status: postStatus,
  publishedAt: nullableIsoDateTime,
};

export const createPostBody = z.object({
  title: postFields.title,
  slug: postFields.slug.optional(),
  excerpt: postFields.excerpt.optional(),
  content: postFields.content.optional(),
  format: postFields.format.default("markdown"),
  blocks: postFields.blocks.optional(),
  coverImage: postFields.coverImage.optional(),
  tags: postFields.tags.optional(),
  status: postFields.status.optional(),
  publishedAt: postFields.publishedAt.optional(),
});
export type CreatePostInput = z.infer<typeof createPostBody>;

/** Règle commune création / modification (après fusion) : contenu requis en markdown, blocs non vides en blocks. */
export function formatIssues(post: { format: PostFormat; content: string; blocks: unknown[] | null }): { path: string; message: string }[] {
  if (post.format === "markdown" && post.content === "") return [{ path: "content", message: CONTENT_REQUIRED }];
  if (post.format === "blocks" && (!post.blocks || post.blocks.length === 0)) return [{ path: "blocks", message: BLOCKS_REQUIRED }];
  return [];
}

export const updatePostBody = z.object(postFields).partial().refine(atLeastOneField, AT_LEAST_ONE_FIELD);
export type UpdatePostInput = z.infer<typeof updatePostBody>;

export const postListQuery = z.object({
  ...pagination(10, 50),
  tag: z.string().trim().min(1).max(30).optional(),
  q: searchQuery.optional(),
  status: z
    .enum(["published", "draft", "all"], { error: "Valeur attendue : published, draft ou all." })
    .default("published"),
});
export type PostListQuery = z.infer<typeof postListQuery>;

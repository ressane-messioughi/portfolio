import { z } from "zod";
import { blocksDocument } from "./blocks.js";
import { imageRef, nullableHttpUrl, nullableImageRef, queryBoolean, slug, text, uniqueStrings } from "./common.js";

export const projectBody = z.object({
  title: text(1, 150),
  slug: slug.optional(),
  year: z
    .number({ error: "Année invalide." })
    .int({ error: "Année invalide." })
    .min(1990, { error: "Année entre 1990 et 2100." })
    .max(2100, { error: "Année entre 1990 et 2100." })
    .nullable()
    .default(null),
  tagline: text(0, 200).default(""),
  description: text(0, 20000).default(""),
  /** v1.13 : page riche en blocs (même éditeur que le Blog) ; null = description seule. */
  blocks: blocksDocument.nullable().default(null),
  highlights: z
    .array(text(1, 200))
    .max(12, { error: "Au plus 12 éléments." })
    .default([]),
  stack: uniqueStrings({ maxItems: 20, min: 1, max: 40 }).default([]),
  coverImage: nullableImageRef.default(null),
  gallery: z.array(imageRef).max(12, { error: "Au plus 12 éléments." }).default([]),
  demoUrl: nullableHttpUrl.default(null),
  repoUrl: nullableHttpUrl.default(null),
  featured: z.boolean({ error: "Booléen attendu." }).default(false),
  published: z.boolean({ error: "Booléen attendu." }).default(true),
});
export type ProjectInput = z.infer<typeof projectBody>;

export const projectOrderBody = z.object({
  ids: z
    .array(z.number({ error: "Identifiant invalide." }).int({ error: "Identifiant invalide." }).positive({ error: "Identifiant invalide." }))
    .refine((ids) => new Set(ids).size === ids.length, { error: "La liste contient des doublons." }),
});
export type ProjectOrderBody = z.infer<typeof projectOrderBody>;

export const projectListQuery = z.object({
  featured: queryBoolean.optional(),
  status: z.enum(["published", "all"], { error: "Valeur attendue : published ou all." }).default("published"),
});
export type ProjectListQuery = z.infer<typeof projectListQuery>;

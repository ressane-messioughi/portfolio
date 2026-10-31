import type { Db } from "../db/connection.js";
import type { ProjectInput } from "../schemas/project.js";
import { HttpError, notFoundError } from "../utils/HttpError.js";
import { slugify, uniqueSlug } from "../utils/slugify.js";
import { NO_VARIANTS, type VariantResolver } from "./imageVariants.js";
import { blockMediaUrls, mediaCapIssue, parseStoredBlocks, type Block } from "../schemas/blocks.js";
import { validationError } from "../utils/HttpError.js";

export type Project = {
  id: number;
  slug: string;
  title: string;
  year: number | null;
  tagline: string;
  description: string;
  blocks: Block[] | null;
  highlights: string[];
  stack: string[];
  coverImage: string | null;
  gallery: string[];
  demoUrl: string | null;
  repoUrl: string | null;
  featured: boolean;
  published: boolean;
  order: number;
  createdAt: string;
  updatedAt: string;
};

type ProjectRow = {
  id: number;
  slug: string;
  title: string;
  year: number | null;
  tagline: string;
  description: string;
  blocks: string | null;
  highlights: string;
  stack: string;
  cover_image: string | null;
  gallery: string;
  demo_url: string | null;
  repo_url: string | null;
  featured: number;
  published: number;
  sort_order: number;
  created_at: string;
  updated_at: string;
};

const parseList = (json: string): string[] => {
  const value: unknown = JSON.parse(json);
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];
};

function rowToProject(row: ProjectRow): Project {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    year: row.year,
    tagline: row.tagline,
    description: row.description,
    blocks: row.blocks === null || row.blocks === undefined ? null : parseStoredBlocks(row.blocks),
    highlights: parseList(row.highlights),
    stack: parseList(row.stack),
    coverImage: row.cover_image,
    gallery: parseList(row.gallery),
    demoUrl: row.demo_url,
    repoUrl: row.repo_url,
    featured: row.featured === 1,
    published: row.published === 1,
    order: row.sort_order,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

const slugTaken = new HttpError(409, "SLUG_TAKEN", "Ce slug est déjà utilisé par un autre projet.");

export function createProjectService(db: Db, variants: VariantResolver = NO_VARIANTS) {
  // v1.8.1 : variantes WebP des images /uploads de l'objet.
  const toProject = (row: ProjectRow) => {
    const p = rowToProject(row);
    return { ...p, imageVariants: variants.collect([p.coverImage, ...p.gallery, ...blockMediaUrls(p.blocks ?? [])]) };
  };
  const findRowById = (id: number) =>
    db.prepare("SELECT * FROM projects WHERE id = ?").get(id) as ProjectRow | undefined;
  const slugOwner = (slug: string) =>
    (db.prepare("SELECT id FROM projects WHERE slug = ?").get(slug) as { id: number } | undefined)?.id;

  function columns(input: ProjectInput) {
    const cap = mediaCapIssue(input.blocks, [input.coverImage, ...input.gallery]);
    if (cap) throw validationError([cap]);
    return {
      title: input.title,
      year: input.year,
      tagline: input.tagline,
      description: input.description,
      blocks: input.blocks && input.blocks.length > 0 ? JSON.stringify(input.blocks) : null,
      highlights: JSON.stringify(input.highlights),
      stack: JSON.stringify(input.stack),
      cover_image: input.coverImage,
      gallery: JSON.stringify(input.gallery),
      demo_url: input.demoUrl,
      repo_url: input.repoUrl,
      featured: input.featured ? 1 : 0,
      published: input.published ? 1 : 0,
    };
  }

  return {
    list(filter: { featured?: boolean; includeUnpublished: boolean }): Project[] {
      const where: string[] = [];
      if (!filter.includeUnpublished) where.push("published = 1");
      if (filter.featured) where.push("featured = 1");
      const sql = `SELECT * FROM projects ${where.length ? `WHERE ${where.join(" AND ")}` : ""} ORDER BY sort_order ASC, id ASC`;
      return (db.prepare(sql).all() as ProjectRow[]).map(toProject);
    },

    getBySlug(slug: string, includeUnpublished: boolean): Project {
      const row = db.prepare("SELECT * FROM projects WHERE slug = ?").get(slug) as ProjectRow | undefined;
      if (!row || (!includeUnpublished && row.published !== 1)) throw notFoundError("Projet introuvable.");
      return toProject(row);
    },

    create(input: ProjectInput): Project {
      return db.transaction(() => {
        let slug: string;
        if (input.slug) {
          if (slugOwner(input.slug) !== undefined) throw slugTaken;
          slug = input.slug;
        } else {
          slug = uniqueSlug(slugify(input.title) || "projet", (s) => slugOwner(s) !== undefined);
        }
        const { max } = db.prepare("SELECT MAX(sort_order) AS max FROM projects").get() as { max: number | null };
        const now = new Date().toISOString();
        const result = db
          .prepare(
            `INSERT INTO projects (slug, title, year, tagline, description, blocks, highlights, stack, cover_image, gallery,
               demo_url, repo_url, featured, published, sort_order, created_at, updated_at)
             VALUES (@slug, @title, @year, @tagline, @description, @blocks, @highlights, @stack, @cover_image, @gallery,
               @demo_url, @repo_url, @featured, @published, @sort_order, @now, @now)`,
          )
          .run({ ...columns(input), slug, sort_order: max === null ? 0 : max + 1, now });
        return toProject(findRowById(Number(result.lastInsertRowid))!);
      })();
    },

    /** Remplacement complet (hors `order`) ; slug omis → slug actuel conservé. */
    replace(id: number, input: ProjectInput): Project {
      return db.transaction(() => {
        const current = findRowById(id);
        if (!current) throw notFoundError("Projet introuvable.");
        const slug = input.slug ?? current.slug;
        const owner = slugOwner(slug);
        if (owner !== undefined && owner !== id) throw slugTaken;
        db.prepare(
          `UPDATE projects SET slug = @slug, title = @title, year = @year, tagline = @tagline, description = @description, blocks = @blocks,
             highlights = @highlights, stack = @stack, cover_image = @cover_image, gallery = @gallery,
             demo_url = @demo_url, repo_url = @repo_url, featured = @featured, published = @published, updated_at = @now
           WHERE id = @id`,
        ).run({ ...columns(input), slug, id, now: new Date().toISOString() });
        return toProject(findRowById(id)!);
      })();
    },

    /** `ids` doit contenir exactement tous les projets existants ; `ids[i]` reçoit `order = i`. */
    reorder(ids: number[]): Project[] {
      return db.transaction(() => {
        const existing = (db.prepare("SELECT id FROM projects").all() as { id: number }[]).map((r) => r.id);
        const wanted = new Set(ids);
        const missing = existing.filter((id) => !wanted.has(id));
        const existingSet = new Set(existing);
        const unknown = ids.filter((id) => !existingSet.has(id));
        if (missing.length || unknown.length) {
          const parts = [
            missing.length ? `identifiants manquants : ${missing.join(", ")}` : "",
            unknown.length ? `identifiants inconnus : ${unknown.join(", ")}` : "",
          ].filter(Boolean);
          const message = `La liste doit contenir exactement tous les projets (${parts.join(" ; ")}).`;
          throw new HttpError(400, "VALIDATION_ERROR", "Données invalides.", [{ path: "ids", message }]);
        }
        const update = db.prepare("UPDATE projects SET sort_order = ? WHERE id = ?");
        ids.forEach((id, index) => update.run(index, id));
        return (db.prepare("SELECT * FROM projects ORDER BY sort_order ASC, id ASC").all() as ProjectRow[]).map(toProject);
      })();
    },

    remove(id: number): void {
      const result = db.prepare("DELETE FROM projects WHERE id = ?").run(id);
      if (result.changes === 0) throw notFoundError("Projet introuvable.");
    },
  };
}

export type ProjectService = ReturnType<typeof createProjectService>;

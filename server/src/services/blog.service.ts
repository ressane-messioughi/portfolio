import type { Db } from "../db/connection.js";
import { formatIssues, type CreatePostInput, type PostFormat, type PostListQuery, type PostStatus, type UpdatePostInput } from "../schemas/blog.js";
import { blockMediaUrls, blocksPlainText, mediaCapIssue, parseStoredBlocks, type Block } from "../schemas/blocks.js";
import { HttpError, notFoundError, validationError } from "../utils/HttpError.js";
import { cutExcerpt, makeExcerpt } from "../utils/excerpt.js";
import { readingTime } from "../utils/readingTime.js";
import { slugify, uniqueSlug } from "../utils/slugify.js";
import { likePattern, paginate, type Paginated } from "./pagination.js";
import { NO_VARIANTS, type VariantResolver } from "./imageVariants.js";

export type PostSummary = {
  id: number;
  slug: string;
  title: string;
  excerpt: string;
  coverImage: string | null;
  tags: string[];
  status: PostStatus;
  /** v1.12 */
  format: PostFormat;
  publishedAt: string | null;
  readingTime: number;
  createdAt: string;
  updatedAt: string;
};

export type Post = PostSummary & { content: string; blocks: Block[] | null };

type PostRow = {
  id: number;
  slug: string;
  title: string;
  excerpt: string;
  content: string;
  cover_image: string | null;
  tags: string;
  status: PostStatus;
  format: PostFormat;
  blocks: string | null;
  published_at: string | null;
  created_at: string;
  updated_at: string;
};

function parseTags(json: string): string[] {
  const value: unknown = JSON.parse(json);
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];
}

const rowBlocks = (row: PostRow): Block[] | null => (row.blocks === null ? null : parseStoredBlocks(row.blocks));

/** v1.12 : texte servant au temps de lecture et à l'extrait par défaut. */
const plainSource = (format: PostFormat, content: string, blocks: Block[] | null): string =>
  format === "blocks" ? blocksPlainText(blocks ?? []) : content;
const defaultExcerpt = (format: PostFormat, content: string, blocks: Block[] | null): string =>
  format === "blocks" ? cutExcerpt(blocksPlainText(blocks ?? [])) : makeExcerpt(content);

function rowToSummary(row: PostRow): PostSummary {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    excerpt: row.excerpt,
    coverImage: row.cover_image,
    tags: parseTags(row.tags),
    status: row.status,
    format: row.format,
    publishedAt: row.published_at,
    readingTime: readingTime(plainSource(row.format, row.content, row.format === "blocks" ? rowBlocks(row) : null)),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

const rowToPost = (row: PostRow): Post => ({ ...rowToSummary(row), content: row.content, blocks: rowBlocks(row) });

const slugTaken = new HttpError(409, "SLUG_TAKEN", "Ce slug est déjà utilisé par un autre article.");

export function createBlogService(db: Db, variants: VariantResolver = NO_VARIANTS) {
  // v1.8.1 : variantes WebP de l'image de couverture.
  const toSummary = (row: PostRow) => {
    const p = rowToSummary(row);
    return { ...p, imageVariants: variants.collect([p.coverImage]) };
  };
  const toPost = (row: PostRow) => {
    const p = rowToPost(row);
    return { ...p, imageVariants: variants.collect([p.coverImage, ...blockMediaUrls(p.blocks ?? [])]) };
  };
  const findRowById = (id: number) => db.prepare("SELECT * FROM posts WHERE id = ?").get(id) as PostRow | undefined;
  const slugOwner = (slug: string) =>
    (db.prepare("SELECT id FROM posts WHERE slug = ?").get(slug) as { id: number } | undefined)?.id;

  return {
    list(query: PostListQuery, isAdmin: boolean): Paginated<PostSummary> {
      const status = isAdmin ? query.status : "published";
      const where: string[] = [];
      const params: Record<string, unknown> = {};
      if (status !== "all") {
        where.push("status = @status");
        params.status = status;
      }
      if (query.tag) {
        where.push("EXISTS (SELECT 1 FROM json_each(posts.tags) WHERE lower(json_each.value) = @tag)");
        params.tag = query.tag.toLowerCase();
      }
      if (query.q) {
        where.push("(title LIKE @q ESCAPE '\\' OR excerpt LIKE @q ESCAPE '\\')");
        params.q = likePattern(query.q);
      }
      const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";
      const { total } = db.prepare(`SELECT COUNT(*) AS total FROM posts ${whereSql}`).get(params) as { total: number };
      const rows = db
        .prepare(
          `SELECT * FROM posts ${whereSql}
           ORDER BY published_at IS NULL, published_at DESC, created_at DESC, id DESC
           LIMIT @limit OFFSET @offset`,
        )
        .all({ ...params, limit: query.limit, offset: (query.page - 1) * query.limit }) as PostRow[];
      return paginate(rows.map(toSummary), query.page, query.limit, total);
    },

    getBySlug(slug: string, isAdmin: boolean): Post {
      const row = db.prepare("SELECT * FROM posts WHERE slug = ?").get(slug) as PostRow | undefined;
      if (!row || (!isAdmin && row.status !== "published")) throw notFoundError("Article introuvable.");
      return toPost(row);
    },

    tags(): { tag: string; count: number }[] {
      return db
        .prepare(
          `SELECT json_each.value AS tag, COUNT(*) AS count
           FROM posts, json_each(posts.tags)
           WHERE posts.status = 'published'
           GROUP BY json_each.value
           ORDER BY count DESC, tag ASC`,
        )
        .all() as { tag: string; count: number }[];
    },

    create(input: CreatePostInput): Post {
      return db.transaction(() => {
        let slug: string;
        if (input.slug) {
          if (slugOwner(input.slug) !== undefined) throw slugTaken;
          slug = input.slug;
        } else {
          slug = uniqueSlug(slugify(input.title) || "article", (s) => slugOwner(s) !== undefined);
        }
        const content = input.content ?? "";
        const blocks = input.blocks ?? null;
        const issues = formatIssues({ format: input.format, content, blocks });
        const cap = mediaCapIssue(blocks, [input.coverImage]);
        if (cap) issues.push(cap);
        if (issues.length) throw validationError(issues);
        const now = new Date().toISOString();
        const status = input.status ?? "draft";
        let publishedAt = input.publishedAt ?? null;
        if (status === "published" && publishedAt === null) publishedAt = now;
        const result = db
          .prepare(
            `INSERT INTO posts (slug, title, excerpt, content, format, blocks, cover_image, tags, status, published_at, created_at, updated_at)
             VALUES (@slug, @title, @excerpt, @content, @format, @blocks, @cover_image, @tags, @status, @published_at, @now, @now)`,
          )
          .run({
            slug,
            title: input.title,
            excerpt: input.excerpt ?? defaultExcerpt(input.format, content, blocks),
            content,
            format: input.format,
            blocks: blocks === null ? null : JSON.stringify(blocks),
            cover_image: input.coverImage ?? null,
            tags: JSON.stringify(input.tags ?? []),
            status,
            published_at: publishedAt,
            now,
          });
        return toPost(findRowById(Number(result.lastInsertRowid))!);
      })();
    },

    update(id: number, input: UpdatePostInput): Post {
      return db.transaction(() => {
        const current = findRowById(id);
        if (!current) throw notFoundError("Article introuvable.");
        if (input.slug !== undefined) {
          const owner = slugOwner(input.slug);
          if (owner !== undefined && owner !== id) throw slugTaken;
        }
        const content = input.content ?? current.content;
        const format = input.format ?? current.format;
        const blocks = input.blocks !== undefined ? input.blocks : rowBlocks(current);
        const issues = formatIssues({ format, content, blocks });
        const cap = mediaCapIssue(blocks, [input.coverImage !== undefined ? input.coverImage : current.cover_image]);
        if (cap) issues.push(cap);
        if (issues.length) throw validationError(issues);
        const status = input.status ?? current.status;
        let publishedAt = input.publishedAt !== undefined ? input.publishedAt : current.published_at;
        const now = new Date().toISOString();
        // Passage (ou maintien) en « published » sans date → maintenant ; repasser en brouillon conserve la date.
        if (status === "published" && publishedAt === null) publishedAt = now;
        let excerpt = current.excerpt;
        if (input.excerpt !== undefined) excerpt = input.excerpt ?? defaultExcerpt(format, content, blocks);
        db.prepare(
          `UPDATE posts SET slug = @slug, title = @title, excerpt = @excerpt, content = @content, format = @format, blocks = @blocks,
             cover_image = @cover_image,
             tags = @tags, status = @status, published_at = @published_at, updated_at = @now
           WHERE id = @id`,
        ).run({
          id,
          slug: input.slug ?? current.slug,
          title: input.title ?? current.title,
          excerpt,
          content,
          format,
          blocks: blocks === null ? null : JSON.stringify(blocks),
          cover_image: input.coverImage !== undefined ? input.coverImage : current.cover_image,
          tags: input.tags !== undefined ? JSON.stringify(input.tags) : current.tags,
          status,
          published_at: publishedAt,
          now,
        });
        return toPost(findRowById(id)!);
      })();
    },

    remove(id: number): void {
      const result = db.prepare("DELETE FROM posts WHERE id = ?").run(id);
      if (result.changes === 0) throw notFoundError("Article introuvable.");
    },
  };
}

export type BlogService = ReturnType<typeof createBlogService>;

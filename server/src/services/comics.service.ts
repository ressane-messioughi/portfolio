import type { Db } from "../db/connection.js";
import type { PostStatus } from "../schemas/blog.js";
import { MAX_COMICS, MAX_COMICS_MESSAGE, type ComicPage, type CreateComicInput, type UpdateComicInput } from "../schemas/comics.js";
import { HttpError, notFoundError, validationError } from "../utils/HttpError.js";
import { slugify, uniqueSlug } from "../utils/slugify.js";
import { NO_VARIANTS, type ImageVariants, type VariantResolver } from "./imageVariants.js";
import { assertExactIds } from "./reorder.js";

/** API v1.12 §6 quindecies. */
export type Comic = {
  id: number;
  slug: string;
  title: string;
  description: string | null;
  coverUrl: string | null;
  status: PostStatus;
  readingDirection: "ltr" | "rtl";
  pages: ComicPage[];
  order: number;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
  imageVariants: Record<string, ImageVariants>;
};
/** Liste : sans `pages`, avec `pageCount`. */
export type ComicSummary = Omit<Comic, "pages"> & { pageCount: number };

type Row = {
  id: number;
  slug: string;
  title: string;
  description: string | null;
  cover_url: string | null;
  status: PostStatus;
  reading_direction: "ltr" | "rtl";
  pages: string;
  sort_order: number;
  published_at: string | null;
  created_at: string;
  updated_at: string;
};

const parsePages = (json: string): ComicPage[] => {
  try {
    const v: unknown = JSON.parse(json);
    return Array.isArray(v) ? (v as ComicPage[]) : [];
  } catch {
    return [];
  }
};
const slugTaken = () => new HttpError(409, "SLUG_TAKEN", "Ce slug est déjà utilisé par un autre album.");

export function createComicService(db: Db, variants: VariantResolver = NO_VARIANTS) {
  const selectById = db.prepare("SELECT * FROM comics WHERE id = ?");
  const selectBySlug = db.prepare("SELECT * FROM comics WHERE slug = ?");
  const selectAll = db.prepare("SELECT * FROM comics ORDER BY sort_order, id");
  const selectPublished = db.prepare("SELECT * FROM comics WHERE status = 'published' ORDER BY sort_order, id");
  const countAll = db.prepare("SELECT COUNT(*) AS n FROM comics");
  const nextOrder = db.prepare("SELECT COALESCE(MAX(sort_order) + 1, 0) AS n FROM comics");
  const insert = db.prepare(
    `INSERT INTO comics (slug, title, description, cover_url, status, reading_direction, pages, sort_order, published_at, created_at, updated_at)
     VALUES (@slug, @title, @description, @coverUrl, @status, @readingDirection, @pages, @order, @publishedAt, @now, @now)`,
  );
  const update = db.prepare(
    `UPDATE comics SET slug = @slug, title = @title, description = @description, cover_url = @coverUrl, status = @status,
       reading_direction = @readingDirection, pages = @pages, published_at = @publishedAt, updated_at = @now
     WHERE id = @id`,
  );
  const remove = db.prepare("DELETE FROM comics WHERE id = ?");
  const setOrder = db.prepare("UPDATE comics SET sort_order = ? WHERE id = ?");

  const base = (r: Row) => ({
    id: r.id,
    slug: r.slug,
    title: r.title,
    description: r.description,
    coverUrl: r.cover_url,
    status: r.status,
    readingDirection: r.reading_direction,
    order: r.sort_order,
    publishedAt: r.published_at,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  });
  const toComic = (r: Row): Comic => {
    const pages = parsePages(r.pages);
    const urls = [r.cover_url, ...pages.flatMap((p) => p.panels.map((panel) => panel.imageUrl))];
    return { ...base(r), pages, imageVariants: variants.collect(urls) };
  };
  const toSummary = (r: Row): ComicSummary => ({
    ...base(r),
    pageCount: parsePages(r.pages).length,
    imageVariants: variants.collect([r.cover_url]),
  });
  const find = (id: number): Row => {
    const row = selectById.get(id) as Row | undefined;
    if (!row) throw notFoundError("Album introuvable.");
    return row;
  };
  const slugOwner = (slug: string) => (selectBySlug.get(slug) as Row | undefined)?.id;
  const all = (): ComicSummary[] => (selectAll.all() as Row[]).map(toSummary);

  return {
    /** Anonyme : publiés ; admin : tous. Toujours sans `pages` (+ `pageCount`), tri `order`. */
    list: (isAdmin: boolean): ComicSummary[] => (isAdmin ? all() : (selectPublished.all() as Row[]).map(toSummary)),

    getBySlug(slug: string, isAdmin: boolean): Comic {
      const row = selectBySlug.get(slug) as Row | undefined;
      if (!row || (!isAdmin && row.status !== "published")) throw notFoundError("Album introuvable.");
      return toComic(row);
    },

    create(input: CreateComicInput): Comic {
      return db.transaction(() => {
        if ((countAll.get() as { n: number }).n >= MAX_COMICS) throw validationError([{ path: "", message: MAX_COMICS_MESSAGE }]);
        let slug: string;
        if (input.slug) {
          if (slugOwner(input.slug) !== undefined) throw slugTaken();
          slug = input.slug;
        } else {
          slug = uniqueSlug(slugify(input.title) || "album", (s) => slugOwner(s) !== undefined);
        }
        const now = new Date().toISOString();
        const info = insert.run({
          ...input,
          slug,
          pages: JSON.stringify(input.pages),
          order: (nextOrder.get() as { n: number }).n,
          publishedAt: input.status === "published" && input.publishedAt === null ? now : input.publishedAt,
          now,
        });
        return toComic(find(Number(info.lastInsertRowid)));
      })();
    },

    update(id: number, input: UpdateComicInput): Comic {
      return db.transaction(() => {
        const c = find(id);
        if (input.slug !== undefined) {
          const owner = slugOwner(input.slug);
          if (owner !== undefined && owner !== id) throw slugTaken();
        }
        const now = new Date().toISOString();
        const status = input.status ?? c.status;
        let publishedAt = input.publishedAt !== undefined ? input.publishedAt : c.published_at;
        if (status === "published" && publishedAt === null) publishedAt = now;
        update.run({
          id,
          slug: input.slug ?? c.slug,
          title: input.title ?? c.title,
          description: input.description !== undefined ? input.description : c.description,
          coverUrl: input.coverUrl !== undefined ? input.coverUrl : c.cover_url,
          status,
          readingDirection: input.readingDirection ?? c.reading_direction,
          pages: input.pages !== undefined ? JSON.stringify(input.pages) : c.pages,
          publishedAt,
          now,
        });
        return toComic(find(id));
      })();
    },

    reorder(ids: number[]): ComicSummary[] {
      return db.transaction(() => {
        assertExactIds(all().map((c) => c.id), ids, "tous les albums");
        ids.forEach((cid, index) => setOrder.run(index, cid));
        return all();
      })();
    },

    remove(id: number): void {
      if (remove.run(id).changes === 0) throw notFoundError("Album introuvable.");
    },
  };
}

export type ComicService = ReturnType<typeof createComicService>;

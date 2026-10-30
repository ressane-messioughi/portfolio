import type { Db } from "../db/connection.js";
import { blockMediaUrls, mediaCapIssue, parseStoredBlocks, type Block } from "../schemas/blocks.js";
import type { PostStatus } from "../schemas/blog.js";
import { MAX_PAGES, MAX_PAGES_MESSAGE, type CreatePageInput, type UpdatePageInput } from "../schemas/pages.js";
import { HttpError, notFoundError, validationError } from "../utils/HttpError.js";
import { slugify, uniqueSlug } from "../utils/slugify.js";
import { NO_VARIANTS, type ImageVariants, type VariantResolver } from "./imageVariants.js";

/** API v1.12 §6 quindecies. */
export type Page = {
  id: number;
  slug: string;
  title: string;
  description: string | null;
  coverImage: string | null;
  blocks: Block[];
  status: PostStatus;
  showInDock: boolean;
  icon: string | null;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
  imageVariants: Record<string, ImageVariants>;
};
export type PageSummary = Omit<Page, "blocks">;

type Row = {
  id: number;
  slug: string;
  title: string;
  description: string | null;
  cover_image: string | null;
  blocks: string;
  status: PostStatus;
  show_in_dock: number;
  icon: string | null;
  published_at: string | null;
  created_at: string;
  updated_at: string;
};

const slugTaken = () => new HttpError(409, "SLUG_TAKEN", "Ce slug est déjà utilisé par une autre page.");
const ORDER_SQL = "ORDER BY published_at IS NULL, published_at DESC, created_at DESC, id DESC";

export function createPageService(db: Db, variants: VariantResolver = NO_VARIANTS) {
  const selectById = db.prepare("SELECT * FROM pages WHERE id = ?");
  const selectBySlug = db.prepare("SELECT * FROM pages WHERE slug = ?");
  const selectAll = db.prepare(`SELECT * FROM pages ${ORDER_SQL}`);
  const selectPublished = db.prepare(`SELECT * FROM pages WHERE status = 'published' ${ORDER_SQL}`);
  const countAll = db.prepare("SELECT COUNT(*) AS n FROM pages");
  const insert = db.prepare(
    `INSERT INTO pages (slug, title, description, cover_image, blocks, status, show_in_dock, icon, published_at, created_at, updated_at)
     VALUES (@slug, @title, @description, @coverImage, @blocks, @status, @showInDock, @icon, @publishedAt, @now, @now)`,
  );
  const update = db.prepare(
    `UPDATE pages SET slug = @slug, title = @title, description = @description, cover_image = @coverImage, blocks = @blocks,
       status = @status, show_in_dock = @showInDock, icon = @icon, published_at = @publishedAt, updated_at = @now
     WHERE id = @id`,
  );
  const remove = db.prepare("DELETE FROM pages WHERE id = ?");

  const toPage = (r: Row): Page => {
    const blocks = parseStoredBlocks(r.blocks);
    return {
      id: r.id,
      slug: r.slug,
      title: r.title,
      description: r.description,
      coverImage: r.cover_image,
      blocks,
      status: r.status,
      showInDock: r.show_in_dock === 1,
      icon: r.icon,
      publishedAt: r.published_at,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
      imageVariants: variants.collect([r.cover_image, r.icon, ...blockMediaUrls(blocks)]),
    };
  };
  const toSummary = (r: Row): PageSummary => {
    const { blocks: _blocks, ...rest } = toPage(r);
    return { ...rest, imageVariants: variants.collect([r.cover_image, r.icon]) };
  };
  const slugOwner = (slug: string) => (selectBySlug.get(slug) as Row | undefined)?.id;
  const find = (id: number): Row => {
    const row = selectById.get(id) as Row | undefined;
    if (!row) throw notFoundError("Page introuvable.");
    return row;
  };

  return {
    /** Anonyme : publiées, sans `blocks` ; admin : toutes, complètes. */
    list(isAdmin: boolean): (Page | PageSummary)[] {
      return isAdmin ? (selectAll.all() as Row[]).map(toPage) : (selectPublished.all() as Row[]).map(toSummary);
    },

    getBySlug(slug: string, isAdmin: boolean): Page {
      const row = selectBySlug.get(slug) as Row | undefined;
      if (!row || (!isAdmin && row.status !== "published")) throw notFoundError("Page introuvable.");
      return toPage(row);
    },

    create(input: CreatePageInput): Page {
      return db.transaction(() => {
        if ((countAll.get() as { n: number }).n >= MAX_PAGES) throw validationError([{ path: "", message: MAX_PAGES_MESSAGE }]);
        let slug: string;
        if (input.slug) {
          if (slugOwner(input.slug) !== undefined) throw slugTaken();
          slug = input.slug;
        } else {
          slug = uniqueSlug(slugify(input.title) || "page", (s) => slugOwner(s) !== undefined);
        }
        const cap = mediaCapIssue(input.blocks, [input.coverImage, input.icon]);
        if (cap) throw validationError([cap]);
        const now = new Date().toISOString();
        const publishedAt = input.status === "published" && input.publishedAt === null ? now : input.publishedAt;
        const info = insert.run({
          ...input,
          slug,
          blocks: JSON.stringify(input.blocks),
          showInDock: input.showInDock ? 1 : 0,
          publishedAt,
          now,
        });
        return toPage(find(Number(info.lastInsertRowid)));
      })();
    },

    update(id: number, input: UpdatePageInput): Page {
      return db.transaction(() => {
        const c = find(id);
        if (input.slug !== undefined) {
          const owner = slugOwner(input.slug);
          if (owner !== undefined && owner !== id) throw slugTaken();
        }
        const cap = mediaCapIssue(input.blocks ?? parseStoredBlocks(c.blocks), [
          input.coverImage !== undefined ? input.coverImage : c.cover_image,
          input.icon !== undefined ? input.icon : c.icon,
        ]);
        if (cap) throw validationError([cap]);
        const now = new Date().toISOString();
        const status = input.status ?? c.status;
        let publishedAt = input.publishedAt !== undefined ? input.publishedAt : c.published_at;
        if (status === "published" && publishedAt === null) publishedAt = now;
        update.run({
          id,
          slug: input.slug ?? c.slug,
          title: input.title ?? c.title,
          description: input.description !== undefined ? input.description : c.description,
          coverImage: input.coverImage !== undefined ? input.coverImage : c.cover_image,
          blocks: input.blocks !== undefined ? JSON.stringify(input.blocks) : c.blocks,
          status,
          showInDock: (input.showInDock ?? c.show_in_dock === 1) ? 1 : 0,
          icon: input.icon !== undefined ? input.icon : c.icon,
          publishedAt,
          now,
        });
        return toPage(find(id));
      })();
    },

    remove(id: number): void {
      if (remove.run(id).changes === 0) throw notFoundError("Page introuvable.");
    },
  };
}

export type PageService = ReturnType<typeof createPageService>;

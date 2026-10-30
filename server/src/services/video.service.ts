import type { Db } from "../db/connection.js";
import { MAX_VIDEOS, MAX_VIDEOS_MESSAGE, type CreateVideoInput, type UpdateVideoInput } from "../schemas/video.js";
import { notFoundError, validationError } from "../utils/HttpError.js";
import { NO_VARIANTS, type VariantResolver } from "./imageVariants.js";

/** API v1.7 §6 sexies. */
export type Video = {
  id: number;
  title: string;
  url: string;
  posterUrl: string | null;
  published: boolean;
  order: number;
  createdAt: string;
  updatedAt: string;
};

type VideoRow = {
  id: number;
  title: string;
  url: string;
  poster_url: string | null;
  published: number;
  sort_order: number;
  created_at: string;
  updated_at: string;
};

const rowToVideo = (row: VideoRow): Video => ({
  id: row.id,
  title: row.title,
  url: row.url,
  posterUrl: row.poster_url,
  published: row.published === 1,
  order: row.sort_order,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

export function createVideoService(db: Db, variants: VariantResolver = NO_VARIANTS) {
  // v1.8.1 : variantes WebP du poster.
  const toVideo = (row: VideoRow) => {
    const v = rowToVideo(row);
    return { ...v, imageVariants: variants.collect([v.posterUrl]) };
  };
  const selectAll = db.prepare("SELECT * FROM videos ORDER BY sort_order ASC, id ASC");
  const selectPublished = db.prepare("SELECT * FROM videos WHERE published = 1 ORDER BY sort_order ASC, id ASC");
  const selectById = db.prepare("SELECT * FROM videos WHERE id = ?");
  const countAll = db.prepare("SELECT COUNT(*) AS n FROM videos");
  const nextOrder = db.prepare("SELECT COALESCE(MAX(sort_order) + 1, 0) AS n FROM videos");
  const insert = db.prepare(
    `INSERT INTO videos (title, url, poster_url, published, sort_order, created_at, updated_at)
     VALUES (@title, @url, @posterUrl, @published, @order, @now, @now)`,
  );
  const update = db.prepare(
    `UPDATE videos SET title = @title, url = @url, poster_url = @posterUrl, published = @published, updated_at = @now
     WHERE id = @id`,
  );
  const remove = db.prepare("DELETE FROM videos WHERE id = ?");
  const setOrder = db.prepare("UPDATE videos SET sort_order = ? WHERE id = ?");

  const all = (): Video[] => (selectAll.all() as VideoRow[]).map(toVideo);

  const find = (id: number): Video => {
    const row = selectById.get(id) as VideoRow | undefined;
    if (!row) throw notFoundError("Vidéo introuvable.");
    return toVideo(row);
  };

  return {
    list({ includeUnpublished }: { includeUnpublished: boolean }): Video[] {
      return includeUnpublished ? all() : (selectPublished.all() as VideoRow[]).map(toVideo);
    },

    create(input: CreateVideoInput): Video {
      return db.transaction(() => {
        if ((countAll.get() as { n: number }).n >= MAX_VIDEOS) {
          throw validationError([{ path: "", message: MAX_VIDEOS_MESSAGE }]);
        }
        const { n: order } = nextOrder.get() as { n: number };
        const info = insert.run({ ...input, published: input.published ? 1 : 0, order, now: new Date().toISOString() });
        return find(Number(info.lastInsertRowid));
      })();
    },

    update(id: number, input: UpdateVideoInput): Video {
      return db.transaction(() => {
        const current = find(id);
        update.run({
          id,
          title: input.title ?? current.title,
          url: input.url ?? current.url,
          posterUrl: input.posterUrl !== undefined ? input.posterUrl : current.posterUrl,
          published: (input.published ?? current.published) ? 1 : 0,
          now: new Date().toISOString(),
        });
        return find(id);
      })();
    },

    reorder(ids: number[]): Video[] {
      return db.transaction(() => {
        const existing = all().map((v) => v.id);
        const wanted = new Set(ids);
        const existingSet = new Set(existing);
        const missing = existing.filter((id) => !wanted.has(id));
        const unknown = ids.filter((id) => !existingSet.has(id));
        if (missing.length || unknown.length) {
          const parts = [
            missing.length ? `identifiants manquants : ${missing.join(", ")}` : "",
            unknown.length ? `identifiants inconnus : ${unknown.join(", ")}` : "",
          ].filter(Boolean);
          throw validationError([
            { path: "ids", message: `La liste doit contenir exactement toutes les vidéos (${parts.join(" ; ")}).` },
          ]);
        }
        ids.forEach((id, index) => setOrder.run(index, id));
        return all();
      })();
    },

    remove(id: number): void {
      if (remove.run(id).changes === 0) throw notFoundError("Vidéo introuvable.");
    },
  };
}

export type VideoService = ReturnType<typeof createVideoService>;

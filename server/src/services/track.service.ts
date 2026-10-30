import type { Db } from "../db/connection.js";
import { MAX_TRACKS, MAX_TRACKS_MESSAGE, type CreateTrackInput, type UpdateTrackInput } from "../schemas/track.js";
import { notFoundError, validationError } from "../utils/HttpError.js";
import { NO_VARIANTS, type VariantResolver } from "./imageVariants.js";

/** API v1.7.1 §6 septies. */
export type Track = {
  id: number;
  title: string;
  artist: string;
  album: string | null;
  url: string;
  coverUrl: string | null;
  durationSec: number | null;
  published: boolean;
  order: number;
  createdAt: string;
  updatedAt: string;
};

type TrackRow = {
  id: number;
  title: string;
  artist: string;
  album: string | null;
  url: string;
  cover_url: string | null;
  duration_sec: number | null;
  published: number;
  sort_order: number;
  created_at: string;
  updated_at: string;
};

const rowToTrack = (row: TrackRow): Track => ({
  id: row.id,
  title: row.title,
  artist: row.artist,
  album: row.album,
  url: row.url,
  coverUrl: row.cover_url,
  durationSec: row.duration_sec,
  published: row.published === 1,
  order: row.sort_order,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

export function createTrackService(db: Db, variants: VariantResolver = NO_VARIANTS) {
  // v1.8.1 : variantes WebP de la pochette.
  const toTrack = (row: TrackRow) => {
    const t = rowToTrack(row);
    return { ...t, imageVariants: variants.collect([t.coverUrl]) };
  };
  const selectAll = db.prepare("SELECT * FROM tracks ORDER BY sort_order ASC, id ASC");
  const selectPublished = db.prepare("SELECT * FROM tracks WHERE published = 1 ORDER BY sort_order ASC, id ASC");
  const selectById = db.prepare("SELECT * FROM tracks WHERE id = ?");
  const countAll = db.prepare("SELECT COUNT(*) AS n FROM tracks");
  const nextOrder = db.prepare("SELECT COALESCE(MAX(sort_order) + 1, 0) AS n FROM tracks");
  const insert = db.prepare(
    `INSERT INTO tracks (title, artist, album, url, cover_url, duration_sec, published, sort_order, created_at, updated_at)
     VALUES (@title, @artist, @album, @url, @coverUrl, @durationSec, @published, @order, @now, @now)`,
  );
  const update = db.prepare(
    `UPDATE tracks SET title = @title, artist = @artist, album = @album, url = @url, cover_url = @coverUrl,
       duration_sec = @durationSec, published = @published, updated_at = @now
     WHERE id = @id`,
  );
  const remove = db.prepare("DELETE FROM tracks WHERE id = ?");
  const setOrder = db.prepare("UPDATE tracks SET sort_order = ? WHERE id = ?");

  const all = (): Track[] => (selectAll.all() as TrackRow[]).map(toTrack);

  const find = (id: number): Track => {
    const row = selectById.get(id) as TrackRow | undefined;
    if (!row) throw notFoundError("Morceau introuvable.");
    return toTrack(row);
  };

  /** Champ nullable : omis = inchangé, null = effacé. */
  const pick = <T>(value: T | undefined, current: T): T => (value !== undefined ? value : current);

  return {
    list({ includeUnpublished }: { includeUnpublished: boolean }): Track[] {
      return includeUnpublished ? all() : (selectPublished.all() as TrackRow[]).map(toTrack);
    },

    create(input: CreateTrackInput): Track {
      return db.transaction(() => {
        if ((countAll.get() as { n: number }).n >= MAX_TRACKS) {
          throw validationError([{ path: "", message: MAX_TRACKS_MESSAGE }]);
        }
        const { n: order } = nextOrder.get() as { n: number };
        const info = insert.run({ ...input, published: input.published ? 1 : 0, order, now: new Date().toISOString() });
        return find(Number(info.lastInsertRowid));
      })();
    },

    update(id: number, input: UpdateTrackInput): Track {
      return db.transaction(() => {
        const current = find(id);
        update.run({
          id,
          title: input.title ?? current.title,
          artist: input.artist ?? current.artist,
          album: pick(input.album, current.album),
          url: input.url ?? current.url,
          coverUrl: pick(input.coverUrl, current.coverUrl),
          durationSec: pick(input.durationSec, current.durationSec),
          published: (input.published ?? current.published) ? 1 : 0,
          now: new Date().toISOString(),
        });
        return find(id);
      })();
    },

    reorder(ids: number[]): Track[] {
      return db.transaction(() => {
        const existing = all().map((t) => t.id);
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
            { path: "ids", message: `La liste doit contenir exactement tous les morceaux (${parts.join(" ; ")}).` },
          ]);
        }
        ids.forEach((id, index) => setOrder.run(index, id));
        return all();
      })();
    },

    remove(id: number): void {
      if (remove.run(id).changes === 0) throw notFoundError("Morceau introuvable.");
    },
  };
}

export type TrackService = ReturnType<typeof createTrackService>;

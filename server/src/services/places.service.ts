import type { Db } from "../db/connection.js";
import {
  DEFAULT_PLACE_ICONS,
  MAX_PLACES,
  MAX_PLACES_MESSAGE,
  roundCoord,
  type CreatePlaceInput,
  type PlaceCategory,
  type PlacePrecision,
  type UpdatePlaceInput,
} from "../schemas/places.js";
import { notFoundError, validationError } from "../utils/HttpError.js";
import { assertExactIds } from "./reorder.js";

/** API v1.11 §6 quattuordecies. */
export type Place = {
  id: number;
  title: string;
  category: PlaceCategory;
  icon: string;
  color: string;
  description: string;
  url: string | null;
  imageUrl: string | null;
  published: boolean;
  lat: number;
  lng: number;
  precision: PlacePrecision;
  order: number;
  createdAt: string;
  updatedAt: string;
};

type PlaceRow = {
  id: number;
  title: string;
  category: PlaceCategory;
  icon: string;
  color: string;
  description: string;
  url: string | null;
  image_url: string | null;
  published: number;
  lat: number;
  lng: number;
  precision: PlacePrecision;
  sort_order: number;
  created_at: string;
  updated_at: string;
};

const toPlace = (r: PlaceRow): Place => ({
  id: r.id,
  title: r.title,
  category: r.category,
  icon: r.icon,
  color: r.color,
  description: r.description,
  url: r.url,
  imageUrl: r.image_url,
  published: r.published === 1,
  lat: r.lat,
  lng: r.lng,
  precision: r.precision,
  order: r.sort_order,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

/** Vue publique : coordonnées arrondies côté serveur, les valeurs exactes ne sortent jamais. */
const toPublic = (p: Place): Place => ({ ...p, lat: roundCoord(p.lat, p.precision), lng: roundCoord(p.lng, p.precision) });

export function createPlaceService(db: Db, opts: { now?: () => Date } = {}) {
  const now = () => (opts.now ?? (() => new Date()))().toISOString();
  const selectAll = db.prepare("SELECT * FROM places ORDER BY sort_order ASC, id ASC");
  const selectPublished = db.prepare("SELECT * FROM places WHERE published = 1 ORDER BY sort_order ASC, id ASC");
  const selectById = db.prepare("SELECT * FROM places WHERE id = ?");
  const countAll = db.prepare("SELECT COUNT(*) AS n FROM places");
  const nextOrder = db.prepare("SELECT COALESCE(MAX(sort_order) + 1, 0) AS n FROM places");
  const insert = db.prepare(
    `INSERT INTO places (title, category, icon, color, description, url, image_url, published, lat, lng, precision, sort_order, created_at, updated_at)
     VALUES (@title, @category, @icon, @color, @description, @url, @imageUrl, @published, @lat, @lng, @precision, @order, @now, @now)`,
  );
  const update = db.prepare(
    `UPDATE places SET title = @title, category = @category, icon = @icon, color = @color, description = @description, url = @url,
       image_url = @imageUrl, published = @published, lat = @lat, lng = @lng, precision = @precision, updated_at = @now
     WHERE id = @id`,
  );
  const remove = db.prepare("DELETE FROM places WHERE id = ?");
  const setOrder = db.prepare("UPDATE places SET sort_order = ? WHERE id = ?");

  const all = (): Place[] => (selectAll.all() as PlaceRow[]).map(toPlace);
  const find = (id: number): Place => {
    const row = selectById.get(id) as PlaceRow | undefined;
    if (!row) throw notFoundError("Repère introuvable.");
    return toPlace(row);
  };

  return {
    /** Anonyme : publiés et arrondis ; admin : valeurs saisies (`status=all` → aussi les non publiés). */
    list({ admin, includeUnpublished }: { admin: boolean; includeUnpublished: boolean }): Place[] {
      if (admin) return includeUnpublished ? all() : (selectPublished.all() as PlaceRow[]).map(toPlace);
      return (selectPublished.all() as PlaceRow[]).map(toPlace).map(toPublic);
    },

    create(input: CreatePlaceInput): Place {
      return db.transaction(() => {
        if ((countAll.get() as { n: number }).n >= MAX_PLACES) throw validationError([{ path: "", message: MAX_PLACES_MESSAGE }]);
        const { n: order } = nextOrder.get() as { n: number };
        const info = insert.run({
          ...input,
          icon: input.icon ?? DEFAULT_PLACE_ICONS[input.category],
          published: input.published ? 1 : 0,
          order,
          now: now(),
        });
        return find(Number(info.lastInsertRowid));
      })();
    },

    update(id: number, input: UpdatePlaceInput): Place {
      return db.transaction(() => {
        const c = find(id);
        update.run({
          id,
          title: input.title ?? c.title,
          category: input.category ?? c.category,
          icon: input.icon ?? c.icon,
          color: input.color ?? c.color,
          description: input.description ?? c.description,
          url: input.url !== undefined ? input.url : c.url,
          imageUrl: input.imageUrl !== undefined ? input.imageUrl : c.imageUrl,
          published: (input.published ?? c.published) ? 1 : 0,
          lat: input.lat ?? c.lat,
          lng: input.lng ?? c.lng,
          precision: input.precision ?? c.precision,
          now: now(),
        });
        return find(id);
      })();
    },

    reorder(ids: number[]): Place[] {
      return db.transaction(() => {
        assertExactIds(all().map((p) => p.id), ids, "tous les repères");
        ids.forEach((id, index) => setOrder.run(index, id));
        return all();
      })();
    },

    remove(id: number): void {
      if (remove.run(id).changes === 0) throw notFoundError("Repère introuvable.");
    },
  };
}

export type PlaceService = ReturnType<typeof createPlaceService>;

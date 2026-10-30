import type { Db } from "../db/connection.js";
import { MAX_HINTS, MAX_HINTS_MESSAGE, fibonacci, type CreateHintInput, type HintLocation, type UpdateHintInput } from "../schemas/hints.js";
import { HttpError, notFoundError, validationError } from "../utils/HttpError.js";

/** API v1.11 §6 quattuordecies. */
export type Hint = {
  id: number;
  index: number;
  value: number;
  text: string;
  location: HintLocation;
  published: boolean;
  createdAt: string;
  updatedAt: string;
};

type HintRow = { id: number; idx: number; value: number; text: string; location: HintLocation; published: number; created_at: string; updated_at: string };

const toHint = (r: HintRow): Hint => ({
  id: r.id,
  index: r.idx,
  value: r.value,
  text: r.text,
  location: r.location,
  published: r.published === 1,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

const indexTaken = () =>
  new HttpError(409, "TRIGGER_TAKEN", "Ce rang est déjà utilisé par un autre indice.", [{ path: "index", message: "Rang déjà utilisé." }]);

export function createHintService(db: Db, opts: { now?: () => Date } = {}) {
  const now = () => (opts.now ?? (() => new Date()))().toISOString();
  const selectAll = db.prepare("SELECT * FROM hints ORDER BY idx ASC, id ASC");
  const selectPublished = db.prepare("SELECT * FROM hints WHERE published = 1 ORDER BY idx ASC, id ASC");
  const selectById = db.prepare("SELECT * FROM hints WHERE id = ?");
  const countAll = db.prepare("SELECT COUNT(*) AS n FROM hints");
  const indexOwner = db.prepare("SELECT id FROM hints WHERE idx = ?");
  const insert = db.prepare(
    "INSERT INTO hints (idx, value, text, location, published, created_at, updated_at) VALUES (@index, @value, @text, @location, @published, @now, @now)",
  );
  const update = db.prepare(
    "UPDATE hints SET idx = @index, value = @value, text = @text, location = @location, published = @published, updated_at = @now WHERE id = @id",
  );
  const remove = db.prepare("DELETE FROM hints WHERE id = ?");

  const find = (id: number): Hint => {
    const row = selectById.get(id) as HintRow | undefined;
    if (!row) throw notFoundError("Indice introuvable.");
    return toHint(row);
  };
  const assertIndexFree = (index: number, exceptId: number | null) => {
    const owner = indexOwner.get(index) as { id: number } | undefined;
    if (owner && owner.id !== exceptId) throw indexTaken();
  };

  return {
    list: ({ includeUnpublished }: { includeUnpublished: boolean }): Hint[] =>
      ((includeUnpublished ? selectAll : selectPublished).all() as HintRow[]).map(toHint),

    create(input: CreateHintInput): Hint {
      return db.transaction(() => {
        if ((countAll.get() as { n: number }).n >= MAX_HINTS) throw validationError([{ path: "", message: MAX_HINTS_MESSAGE }]);
        assertIndexFree(input.index, null);
        const info = insert.run({ ...input, value: input.value ?? fibonacci(input.index), published: input.published ? 1 : 0, now: now() });
        return find(Number(info.lastInsertRowid));
      })();
    },

    update(id: number, input: UpdateHintInput): Hint {
      return db.transaction(() => {
        const c = find(id);
        const index = input.index ?? c.index;
        assertIndexFree(index, id);
        update.run({
          id,
          index,
          value: input.value ?? c.value,
          text: input.text ?? c.text,
          location: input.location ?? c.location,
          published: (input.published ?? c.published) ? 1 : 0,
          now: now(),
        });
        return find(id);
      })();
    },

    remove(id: number): void {
      if (remove.run(id).changes === 0) throw notFoundError("Indice introuvable.");
    },
  };
}

export type HintService = ReturnType<typeof createHintService>;

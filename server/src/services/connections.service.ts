import type { Db } from "../db/connection.js";
import {
  MAX_CONNECTIONS,
  MAX_CONNECTIONS_MESSAGE,
  type CreateConnectionInput,
  type UpdateConnectionInput,
} from "../schemas/connections.js";
import { notFoundError, validationError } from "../utils/HttpError.js";
import { assertExactIds } from "./reorder.js";

/** API v1.12 §6 quindecies. */
export type Connection = {
  id: number;
  firstName: string;
  lastName: string;
  role: string | null;
  photoUrl: string | null;
  linkedinUrl: string;
  signal: 1 | 2 | 3;
  order: number;
  createdAt: string;
  updatedAt: string;
};

type Row = {
  id: number;
  first_name: string;
  last_name: string;
  role: string | null;
  photo_url: string | null;
  linkedin_url: string;
  signal: 1 | 2 | 3;
  sort_order: number;
  created_at: string;
  updated_at: string;
};

const toConnection = (r: Row): Connection => ({
  id: r.id,
  firstName: r.first_name,
  lastName: r.last_name,
  role: r.role,
  photoUrl: r.photo_url,
  linkedinUrl: r.linkedin_url,
  signal: r.signal,
  order: r.sort_order,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

export function createConnectionService(db: Db) {
  const selectById = db.prepare("SELECT * FROM connections WHERE id = ?");
  const selectAll = db.prepare("SELECT * FROM connections ORDER BY sort_order, id");
  const countAll = db.prepare("SELECT COUNT(*) AS n FROM connections");
  const nextOrder = db.prepare("SELECT COALESCE(MAX(sort_order) + 1, 0) AS n FROM connections");
  const insert = db.prepare(
    `INSERT INTO connections (first_name, last_name, role, photo_url, linkedin_url, signal, sort_order, created_at, updated_at)
     VALUES (@firstName, @lastName, @role, @photoUrl, @linkedinUrl, @signal, @order, @now, @now)`,
  );
  const update = db.prepare(
    `UPDATE connections SET first_name = @firstName, last_name = @lastName, role = @role, photo_url = @photoUrl,
       linkedin_url = @linkedinUrl, signal = @signal, updated_at = @now
     WHERE id = @id`,
  );
  const remove = db.prepare("DELETE FROM connections WHERE id = ?");
  const setOrder = db.prepare("UPDATE connections SET sort_order = ? WHERE id = ?");

  const find = (id: number): Row => {
    const row = selectById.get(id) as Row | undefined;
    if (!row) throw notFoundError("Connexion introuvable.");
    return row;
  };
  const list = (): Connection[] => (selectAll.all() as Row[]).map(toConnection);

  return {
    list,

    create(input: CreateConnectionInput): Connection {
      return db.transaction(() => {
        if ((countAll.get() as { n: number }).n >= MAX_CONNECTIONS) throw validationError([{ path: "", message: MAX_CONNECTIONS_MESSAGE }]);
        const info = insert.run({ ...input, order: (nextOrder.get() as { n: number }).n, now: new Date().toISOString() });
        return toConnection(find(Number(info.lastInsertRowid)));
      })();
    },

    update(id: number, input: UpdateConnectionInput): Connection {
      return db.transaction(() => {
        const c = toConnection(find(id));
        update.run({
          id,
          firstName: input.firstName ?? c.firstName,
          lastName: input.lastName ?? c.lastName,
          role: input.role !== undefined ? input.role : c.role,
          photoUrl: input.photoUrl !== undefined ? input.photoUrl : c.photoUrl,
          linkedinUrl: input.linkedinUrl ?? c.linkedinUrl,
          signal: input.signal ?? c.signal,
          now: new Date().toISOString(),
        });
        return toConnection(find(id));
      })();
    },

    reorder(ids: number[]): Connection[] {
      return db.transaction(() => {
        assertExactIds(list().map((c) => c.id), ids, "toutes les connexions");
        ids.forEach((cid, index) => setOrder.run(index, cid));
        return list();
      })();
    },

    remove(id: number): void {
      if (remove.run(id).changes === 0) throw notFoundError("Connexion introuvable.");
    },
  };
}

export type ConnectionService = ReturnType<typeof createConnectionService>;

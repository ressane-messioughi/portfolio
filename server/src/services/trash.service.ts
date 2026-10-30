import type { Db } from "../db/connection.js";
import {
  MAX_TRASH_DEPTH,
  MAX_TRASH_NODES,
  type CreateTrashNodeInput,
  type TrashKind,
  type UpdateTrashNodeInput,
} from "../schemas/trash.js";
import { HttpError, notFoundError, validationError } from "../utils/HttpError.js";

/** API v1.12 §6 quindecies. */
export type TrashNode = {
  id: number;
  parentId: number | null;
  kind: TrashKind;
  name: string;
  content: string | null;
  fileUrl: string | null;
  hidden: boolean;
  order: number;
  createdAt: string;
  updatedAt: string;
};

type Row = {
  id: number;
  parent_id: number | null;
  kind: TrashKind;
  name: string;
  content: string | null;
  file_url: string | null;
  hidden: number;
  sort_order: number;
  created_at: string;
  updated_at: string;
};

const toNode = (r: Row): TrashNode => ({
  id: r.id,
  parentId: r.parent_id,
  kind: r.kind,
  name: r.name,
  content: r.content,
  fileUrl: r.file_url,
  hidden: r.hidden === 1,
  order: r.sort_order,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

const nameKey = (name: string): string => name.normalize("NFC").toLocaleLowerCase("fr");
const nameTaken = () => new HttpError(409, "NAME_TAKEN", "Un élément porte déjà ce nom dans ce dossier.");

export function createTrashService(db: Db) {
  const selectAll = db.prepare("SELECT * FROM trash_nodes ORDER BY parent_id IS NOT NULL, parent_id, sort_order, id");
  const selectById = db.prepare("SELECT * FROM trash_nodes WHERE id = ?");
  const selectSiblings = db.prepare("SELECT id, name FROM trash_nodes WHERE parent_id IS ?");
  const countAll = db.prepare("SELECT COUNT(*) AS n FROM trash_nodes");
  const nextOrder = db.prepare("SELECT COALESCE(MAX(sort_order) + 1, 0) AS n FROM trash_nodes WHERE parent_id IS ?");
  const insert = db.prepare(
    `INSERT INTO trash_nodes (parent_id, kind, name, content, file_url, hidden, sort_order, created_at, updated_at)
     VALUES (@parentId, @kind, @name, @content, @fileUrl, @hidden, @order, @now, @now)`,
  );
  const update = db.prepare(
    `UPDATE trash_nodes SET parent_id = @parentId, name = @name, content = @content, file_url = @fileUrl, hidden = @hidden,
       sort_order = @order, updated_at = @now
     WHERE id = @id`,
  );
  const remove = db.prepare("DELETE FROM trash_nodes WHERE id = ?");

  const find = (id: number): Row => {
    const row = selectById.get(id) as Row | undefined;
    if (!row) throw notFoundError("Élément introuvable.");
    return row;
  };
  const all = (): Row[] => selectAll.all() as Row[];

  /** Parent existant et de type dossier ; renvoie sa profondeur (racine = 0). */
  const parentDepth = (rows: Map<number, Row>, parentId: number | null): number => {
    if (parentId === null) return 0;
    const parent = rows.get(parentId);
    if (!parent) throw validationError([{ path: "parentId", message: "Dossier parent introuvable." }]);
    if (parent.kind !== "folder") throw validationError([{ path: "parentId", message: "Le parent doit être un dossier." }]);
    let depth = 1;
    for (let p = parent.parent_id; p !== null; p = rows.get(p)?.parent_id ?? null) depth += 1;
    return depth;
  };
  const assertNameFree = (parentId: number | null, name: string, selfId?: number) => {
    const key = nameKey(name);
    const siblings = selectSiblings.all(parentId) as { id: number; name: string }[];
    if (siblings.some((s) => s.id !== selfId && nameKey(s.name) === key)) throw nameTaken();
  };
  /** Hauteur du sous-arbre (nœud seul = 1). */
  const subtreeHeight = (rows: Row[], id: number): number => {
    const children = rows.filter((r) => r.parent_id === id);
    return 1 + children.reduce((max, c) => Math.max(max, subtreeHeight(rows, c.id)), 0);
  };
  const depthError = () => validationError([{ path: "parentId", message: `Profondeur maximale atteinte (${MAX_TRASH_DEPTH} niveaux).` }]);

  return {
    /** Arbre plat ; anonyme : sans les nœuds masqués ni leurs descendants. */
    list(isAdmin: boolean): TrashNode[] {
      const rows = all();
      if (isAdmin) return rows.map(toNode);
      const byId = new Map(rows.map((r) => [r.id, r]));
      const visible = (r: Row): boolean => {
        for (let cur: Row | undefined = r; cur; cur = cur.parent_id === null ? undefined : byId.get(cur.parent_id)) {
          if (cur.hidden === 1) return false;
        }
        return true;
      };
      return rows.filter(visible).map(toNode);
    },

    create(input: CreateTrashNodeInput): TrashNode {
      return db.transaction(() => {
        if ((countAll.get() as { n: number }).n >= MAX_TRASH_NODES) {
          throw validationError([{ path: "", message: `Nombre maximal d'éléments atteint (${MAX_TRASH_NODES}).` }]);
        }
        const rows = new Map(all().map((r) => [r.id, r]));
        if (parentDepth(rows, input.parentId) + 1 > MAX_TRASH_DEPTH) throw depthError();
        assertNameFree(input.parentId, input.name);
        const info = insert.run({
          parentId: input.parentId,
          kind: input.kind,
          name: input.name,
          content: input.kind === "text" ? (input.content ?? "") : null,
          fileUrl: input.kind === "file" ? input.fileUrl : null,
          hidden: input.hidden ? 1 : 0,
          order: (nextOrder.get(input.parentId) as { n: number }).n,
          now: new Date().toISOString(),
        });
        return toNode(find(Number(info.lastInsertRowid)));
      })();
    },

    update(id: number, input: UpdateTrashNodeInput): TrashNode {
      return db.transaction(() => {
        const c = find(id);
        if (input.content !== undefined && c.kind !== "text") {
          throw validationError([{ path: "content", message: "Réservé aux nœuds de type text." }]);
        }
        if (input.fileUrl !== undefined && c.kind !== "file") {
          throw validationError([{ path: "fileUrl", message: "Réservé aux nœuds de type file." }]);
        }
        const list = all();
        const rows = new Map(list.map((r) => [r.id, r]));
        const parentId = input.parentId !== undefined ? input.parentId : c.parent_id;
        const moved = parentId !== c.parent_id;
        if (moved) {
          // Cycle : le nouveau parent ne peut être ni le nœud ni l'un de ses descendants.
          for (let p = parentId; p !== null; p = rows.get(p)?.parent_id ?? null) {
            if (p === id) throw validationError([{ path: "parentId", message: "Impossible de déplacer un dossier dans lui-même ou l'un de ses sous-dossiers." }]);
          }
          if (parentDepth(rows, parentId) + subtreeHeight(list, id) > MAX_TRASH_DEPTH) throw depthError();
        }
        const name = input.name ?? c.name;
        if (moved || nameKey(name) !== nameKey(c.name)) assertNameFree(parentId, name, id);
        update.run({
          id,
          parentId,
          name,
          content: input.content !== undefined ? input.content : c.content,
          fileUrl: input.fileUrl !== undefined ? input.fileUrl : c.file_url,
          hidden: (input.hidden ?? c.hidden === 1) ? 1 : 0,
          order: input.order ?? (moved ? (nextOrder.get(parentId) as { n: number }).n : c.sort_order),
          now: new Date().toISOString(),
        });
        return toNode(find(id));
      })();
    },

    /** Récursif (ON DELETE CASCADE). Les fichiers /uploads référencés ne sont pas supprimés. */
    remove(id: number): void {
      if (remove.run(id).changes === 0) throw notFoundError("Élément introuvable.");
    },
  };
}

export type TrashService = ReturnType<typeof createTrashService>;

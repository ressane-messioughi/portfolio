import type { Db } from "../db/connection.js";
import type { CreateHistoryInput, HistoryFilters } from "../schemas/terminalHistory.js";
import { addDays, startOfZonedDay } from "../utils/today.js";
import { likePattern, paginate, type Paginated } from "./pagination.js";

/** API v1.8 §6 octies — aucune IP ni user-agent n'est stocké. */
export type TerminalHistoryEntry = {
  id: number;
  input: string;
  resolved: string | null;
  sessionId: string;
  createdAt: string;
};

type HistoryRow = { id: number; input: string; resolved: string | null; session_id: string; created_at: string };

const toEntry = (row: HistoryRow): TerminalHistoryEntry => ({
  id: row.id,
  input: row.input,
  resolved: row.resolved,
  sessionId: row.session_id,
  createdAt: row.created_at,
});

type Range = { from?: string | undefined; to?: string | undefined };

export function createTerminalHistoryService(db: Db, opts: { timezone: string; now?: () => Date }) {
  const now = opts.now ?? (() => new Date());
  const insert = db.prepare(
    "INSERT INTO terminal_history (input, resolved, session_id, created_at) VALUES (@input, @resolved, @sessionId, @createdAt)",
  );

  /** Plage de dates "YYYY-MM-DD" incluses, dans APP_TIMEZONE → bornes UTC [début, fin[. */
  function rangeWhere(range: Range, where: string[], params: Record<string, unknown>): void {
    if (range.from) {
      where.push("created_at >= @fromIso");
      params.fromIso = startOfZonedDay(range.from, opts.timezone).toISOString();
    }
    if (range.to) {
      where.push("created_at < @toIso");
      params.toIso = startOfZonedDay(addDays(range.to, 1), opts.timezone).toISOString();
    }
  }

  function buildWhere(filters: HistoryFilters): { sql: string; params: Record<string, unknown> } {
    const where: string[] = [];
    const params: Record<string, unknown> = {};
    if (filters.q) {
      // LIKE est insensible à la casse pour l'ASCII ; lower() des deux côtés pour les lettres accentuées courantes.
      where.push("lower(input) LIKE lower(@q) ESCAPE '\\'");
      params.q = likePattern(filters.q);
    }
    rangeWhere(filters, where, params);
    if (filters.unknown) where.push("resolved IS NULL");
    return { sql: where.length ? `WHERE ${where.join(" AND ")}` : "", params };
  }

  return {
    record(input: CreateHistoryInput): void {
      insert.run({ ...input, createdAt: now().toISOString() });
    },

    list(filters: HistoryFilters & { page: number; limit: number }): Paginated<TerminalHistoryEntry> {
      const { sql, params } = buildWhere(filters);
      const { n } = db.prepare(`SELECT COUNT(*) AS n FROM terminal_history ${sql}`).get(params) as { n: number };
      const rows = db
        .prepare(`SELECT * FROM terminal_history ${sql} ORDER BY created_at DESC, id DESC LIMIT @limit OFFSET @offset`)
        .all({ ...params, limit: filters.limit, offset: (filters.page - 1) * filters.limit }) as HistoryRow[];
      return paginate(rows.map(toEntry), filters.page, filters.limit, n);
    },

    /** Toutes les entrées filtrées (CSV), parcourues sans tout charger en mémoire. */
    *iterate(filters: HistoryFilters): Generator<TerminalHistoryEntry> {
      const { sql, params } = buildWhere(filters);
      const stmt = db.prepare(`SELECT * FROM terminal_history ${sql} ORDER BY created_at DESC, id DESC`);
      for (const row of stmt.iterate(params) as Iterable<HistoryRow>) yield toEntry(row);
    },

    remove(query: Range & { all?: boolean | undefined }): number {
      if (query.all) return db.prepare("DELETE FROM terminal_history").run().changes;
      const where: string[] = [];
      const params: Record<string, unknown> = {};
      rangeWhere(query, where, params);
      return db.prepare(`DELETE FROM terminal_history WHERE ${where.join(" AND ")}`).run(params).changes;
    },

    /** Supprime les entrées de plus de `days` jours (par rapport à `at`). Renvoie le nombre supprimé. */
    purgeOlderThan(days: number, at: Date = now()): number {
      const limit = new Date(at.getTime() - days * 24 * 60 * 60 * 1000).toISOString();
      return db.prepare("DELETE FROM terminal_history WHERE created_at < ?").run(limit).changes;
    },
  };
}

export type TerminalHistoryService = ReturnType<typeof createTerminalHistoryService>;

const CSV_DANGEROUS = /^[=+\-@\t\r]/;

/** Cellule CSV : neutralise l'injection de formule (préfixe '), puis échappe selon RFC 4180. */
export function csvCell(value: string | number | null): string {
  let text = value === null ? "" : String(value);
  if (CSV_DANGEROUS.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

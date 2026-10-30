import type { Db } from "../db/connection.js";
import {
  PROSPECT_STATUSES,
  type CreateProspectInput,
  type ProspectListQuery,
  type ProspectSource,
  type ProspectStatus,
  type UpdateProspectInput,
} from "../schemas/prospect.js";
import { notFoundError } from "../utils/HttpError.js";
import { today } from "../utils/today.js";
import { likePattern, paginate, type Paginated } from "./pagination.js";

export type Prospect = {
  id: number;
  name: string;
  company: string | null;
  email: string | null;
  phone: string | null;
  website: string | null;
  source: ProspectSource;
  status: ProspectStatus;
  estimatedValue: number | null;
  notes: string;
  nextFollowUp: string | null;
  lastContactedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type ProspectStats = {
  total: number;
  byStatus: Record<ProspectStatus, number>;
  due: number;
  overdue: number;
  pipelineValue: number;
};

type ProspectRow = {
  id: number;
  name: string;
  company: string | null;
  email: string | null;
  phone: string | null;
  website: string | null;
  source: ProspectSource;
  status: ProspectStatus;
  estimated_value: number | null;
  notes: string;
  next_follow_up: string | null;
  last_contacted_at: string | null;
  created_at: string;
  updated_at: string;
};

const toProspect = (row: ProspectRow): Prospect => ({
  id: row.id,
  name: row.name,
  company: row.company,
  email: row.email,
  phone: row.phone,
  website: row.website,
  source: row.source,
  status: row.status,
  estimatedValue: row.estimated_value,
  notes: row.notes,
  nextFollowUp: row.next_follow_up,
  lastContactedAt: row.last_contacted_at,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

/** Champ API → colonne SQL (sert au tri et aux mises à jour). */
const COLUMNS = {
  name: "name",
  company: "company",
  email: "email",
  phone: "phone",
  website: "website",
  source: "source",
  status: "status",
  estimatedValue: "estimated_value",
  notes: "notes",
  nextFollowUp: "next_follow_up",
  lastContactedAt: "last_contacted_at",
  updatedAt: "updated_at",
  createdAt: "created_at",
} as const;

const OPEN_STATUS_SQL = "status NOT IN ('won', 'lost')";

export function createProspectService(db: Db, timezone: string) {
  const findRowById = (id: number) =>
    db.prepare("SELECT * FROM prospects WHERE id = ?").get(id) as ProspectRow | undefined;

  return {
    list(query: ProspectListQuery): Paginated<Prospect> {
      const where: string[] = [];
      const params: Record<string, unknown> = {};
      if (query.status?.length) {
        const keys = query.status.map((s, i) => {
          params[`status${i}`] = s;
          return `@status${i}`;
        });
        where.push(`status IN (${keys.join(", ")})`);
      }
      if (query.source) {
        where.push("source = @source");
        params.source = query.source;
      }
      if (query.q) {
        where.push(
          "(name LIKE @q ESCAPE '\\' OR company LIKE @q ESCAPE '\\' OR email LIKE @q ESCAPE '\\' OR notes LIKE @q ESCAPE '\\')",
        );
        params.q = likePattern(query.q);
      }
      if (query.due) {
        where.push(`next_follow_up IS NOT NULL AND next_follow_up <= @today AND ${OPEN_STATUS_SQL}`);
        params.today = today(timezone);
      }
      const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";

      const column = COLUMNS[query.sort];
      const direction = (query.order ?? (query.sort === "nextFollowUp" || query.sort === "name" ? "asc" : "desc")).toUpperCase();
      const collate = query.sort === "name" ? " COLLATE NOCASE" : "";
      // Les null sont toujours en dernier, quel que soit le sens.
      const orderSql = `ORDER BY ${column} IS NULL, ${column}${collate} ${direction}, id ${direction}`;

      const { total } = db.prepare(`SELECT COUNT(*) AS total FROM prospects ${whereSql}`).get(params) as {
        total: number;
      };
      const rows = db
        .prepare(`SELECT * FROM prospects ${whereSql} ${orderSql} LIMIT @limit OFFSET @offset`)
        .all({ ...params, limit: query.limit, offset: (query.page - 1) * query.limit }) as ProspectRow[];
      return paginate(rows.map(toProspect), query.page, query.limit, total);
    },

    stats(): ProspectStats {
      const byStatus = Object.fromEntries(PROSPECT_STATUSES.map((s) => [s, 0])) as Record<ProspectStatus, number>;
      const rows = db.prepare("SELECT status, COUNT(*) AS count FROM prospects GROUP BY status").all() as {
        status: ProspectStatus;
        count: number;
      }[];
      let total = 0;
      for (const row of rows) {
        byStatus[row.status] = row.count;
        total += row.count;
      }
      const t = today(timezone);
      const agg = db
        .prepare(
          `SELECT
             COALESCE(SUM(CASE WHEN next_follow_up IS NOT NULL AND next_follow_up <= @today THEN 1 ELSE 0 END), 0) AS due,
             COALESCE(SUM(CASE WHEN next_follow_up IS NOT NULL AND next_follow_up < @today THEN 1 ELSE 0 END), 0) AS overdue,
             COALESCE(SUM(estimated_value), 0) AS pipelineValue
           FROM prospects WHERE ${OPEN_STATUS_SQL}`,
        )
        .get({ today: t }) as { due: number; overdue: number; pipelineValue: number };
      return {
        total,
        byStatus,
        due: agg.due,
        overdue: agg.overdue,
        pipelineValue: Math.round(agg.pipelineValue * 100) / 100,
      };
    },

    get(id: number): Prospect {
      const row = findRowById(id);
      if (!row) throw notFoundError("Prospect introuvable.");
      return toProspect(row);
    },

    create(input: CreateProspectInput): Prospect {
      const now = new Date().toISOString();
      const result = db
        .prepare(
          `INSERT INTO prospects (name, company, email, phone, website, source, status, estimated_value, notes,
             next_follow_up, last_contacted_at, created_at, updated_at)
           VALUES (@name, @company, @email, @phone, @website, @source, @status, @estimatedValue, @notes,
             @nextFollowUp, @lastContactedAt, @now, @now)`,
        )
        .run({ ...input, now });
      return toProspect(findRowById(Number(result.lastInsertRowid))!);
    },

    update(id: number, input: UpdateProspectInput): Prospect {
      const sets: string[] = [];
      const params: Record<string, unknown> = { id, now: new Date().toISOString() };
      for (const [key, value] of Object.entries(input)) {
        if (value === undefined || !(key in COLUMNS)) continue;
        sets.push(`${COLUMNS[key as keyof typeof COLUMNS]} = @${key}`);
        params[key] = value;
      }
      sets.push("updated_at = @now");
      const result = db.prepare(`UPDATE prospects SET ${sets.join(", ")} WHERE id = @id`).run(params);
      if (result.changes === 0) throw notFoundError("Prospect introuvable.");
      return toProspect(findRowById(id)!);
    },

    remove(id: number): void {
      const result = db.prepare("DELETE FROM prospects WHERE id = ?").run(id);
      if (result.changes === 0) throw notFoundError("Prospect introuvable.");
    },
  };
}

export type ProspectService = ReturnType<typeof createProspectService>;

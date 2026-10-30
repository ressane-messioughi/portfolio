import type { Db } from "../db/connection.js";
import type { SessionListQuery } from "../schemas/sessions.js";
import { notFoundError } from "../utils/HttpError.js";
import type { JourneyEvent, JourneyService } from "./journey.service.js";
import { likePattern, paginate, type Paginated } from "./pagination.js";
import type { ReplayMeta, ReplayService } from "./replay.service.js";

// API v1.10 §6 duodecies — sessions (admin) : visite + parcours + commandes + métadonnées du replay.

export type SessionSummary = {
  id: string;
  day: string;
  createdAt: string;
  path: string;
  layout: string;
  browser: string;
  referrerHost: string | null;
  durationSec: number | null;
  counts: { pages: number; apps: number; sites: number; commands: number };
  replay: ReplayMeta | null;
};

type Row = {
  id: string;
  day: string;
  created_at: string;
  path: string;
  layout: string;
  browser: string;
  referrer_host: string | null;
  duration_sec: number | null;
  visitor_hash: string | null;
  lang: string | null;
};

export function createSessionService(db: Db, deps: { journey: JourneyService; replay: ReplayService }) {
  const selectOne = db.prepare("SELECT * FROM visits WHERE id = ?");
  const counts = db.prepare(
    `SELECT
       (SELECT COUNT(*) FROM journey_events WHERE visit_id = @id AND type = 'page') AS pages,
       (SELECT COUNT(*) FROM journey_events WHERE visit_id = @id AND type = 'app') AS apps,
       (SELECT COUNT(*) FROM journey_events WHERE visit_id = @id AND type = 'safari') AS sites,
       (SELECT COUNT(*) FROM terminal_history WHERE session_id = @id) AS commands`,
  );

  const summarize = (r: Row): SessionSummary => ({
    id: r.id,
    day: r.day,
    createdAt: r.created_at,
    path: r.path,
    layout: r.layout,
    browser: r.browser,
    referrerHost: r.referrer_host,
    durationSec: r.duration_sec,
    counts: counts.get({ id: r.id }) as SessionSummary["counts"],
    replay: deps.replay.metaFor(r.id),
  });

  const find = (id: string): Row => {
    const row = selectOne.get(id) as Row | undefined;
    if (!row) throw notFoundError("Session introuvable.");
    return row;
  };

  return {
    list(q: SessionListQuery): Paginated<SessionSummary> {
      const where: string[] = [];
      const params: Record<string, unknown> = {};
      if (q.from) (where.push("day >= @from"), (params.from = q.from));
      if (q.to) (where.push("day <= @to"), (params.to = q.to));
      if (q.layout) (where.push("layout = @layout"), (params.layout = q.layout));
      if (q.q) (where.push("id LIKE @q ESCAPE '\\'"), (params.q = likePattern(q.q)));
      if (q.hasReplay !== undefined) {
        where.push(`${q.hasReplay ? "" : "NOT "}EXISTS (SELECT 1 FROM replay_chunks c WHERE c.visit_id = visits.id)`);
      }
      const sql = where.length ? `WHERE ${where.join(" AND ")}` : "";
      const { n } = db.prepare(`SELECT COUNT(*) AS n FROM visits ${sql}`).get(params) as { n: number };
      const rows = db
        .prepare(`SELECT * FROM visits ${sql} ORDER BY created_at DESC, rowid DESC LIMIT @limit OFFSET @offset`)
        .all({ ...params, limit: q.limit, offset: (q.page - 1) * q.limit }) as Row[];
      return paginate(rows.map(summarize), q.page, q.limit, n);
    },

    detail(id: string): { session: SessionSummary; events: JourneyEvent[] } {
      return { session: summarize(find(id)), events: deps.journey.eventsFor(id) };
    },

    /** Droit d'accès : tout sauf les événements rrweb. */
    export(id: string) {
      const row = find(id);
      return {
        exportedAt: new Date().toISOString(),
        visit: {
          id: row.id,
          day: row.day,
          createdAt: row.created_at,
          visitor: row.visitor_hash ? row.visitor_hash.slice(0, 8) : null,
          path: row.path,
          referrerHost: row.referrer_host,
          layout: row.layout,
          browser: row.browser,
          lang: row.lang,
          durationSec: row.duration_sec,
        },
        events: deps.journey.eventsFor(id),
        replay: deps.replay.metaFor(id),
      };
    },

    /** Droit à l'effacement : visite, événements, commandes liées et replay (`visit_totals` inchangé). */
    remove(id: string): { visits: number; events: number; commands: number; replayChunks: number } {
      return db.transaction(() => ({
        events: db.prepare("DELETE FROM journey_events WHERE visit_id = ?").run(id).changes,
        commands: db.prepare("DELETE FROM terminal_history WHERE session_id = ?").run(id).changes,
        replayChunks: deps.replay.remove(id),
        visits: db.prepare("DELETE FROM visits WHERE id = ?").run(id).changes,
      }))();
    },
  };
}

export type SessionService = ReturnType<typeof createSessionService>;

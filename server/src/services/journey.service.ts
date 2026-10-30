import type { Db } from "../db/connection.js";
import { MAX_EVENTS_PER_SESSION, SAFARI_TITLE_MAX, normalizeSafariUrl, type JourneyEventInput } from "../schemas/journey.js";

// API v1.10 §6 duodecies — parcours (page, app, safari) ; `command` est lu depuis terminal_history.

export type JourneyEvent =
  | { type: "page"; at: string; path: string }
  | { type: "app"; at: string; appId: string; action: "open" | "close" }
  | { type: "safari"; at: string; url: string; host: string; title: string | null; embeddable: boolean; reason: string }
  | { type: "command"; at: string; input: string; resolved: string | null };

type EventRow = { type: "page" | "app" | "safari"; at: string; data_json: string };
const DAY_MS = 24 * 60 * 60 * 1000;

export function createJourneyService(db: Db, opts: { now?: () => Date } = {}) {
  const now = opts.now ?? (() => new Date());
  const countFor = db.prepare("SELECT COUNT(*) AS n FROM journey_events WHERE visit_id = ?");
  const insert = db.prepare("INSERT INTO journey_events (visit_id, type, at, data_json, created_at) VALUES (?, ?, ?, ?, ?)");
  const selectFor = db.prepare("SELECT type, at, data_json FROM journey_events WHERE visit_id = ? ORDER BY at ASC, id ASC");
  const commandsFor = db.prepare(
    "SELECT input, resolved, created_at FROM terminal_history WHERE session_id = ? ORDER BY created_at ASC, id ASC",
  );

  /** `at` borné à [début de visite, maintenant]. */
  const clampAt = (at: string, start: number, end: number): string => new Date(Math.min(end, Math.max(start, Date.parse(at)))).toISOString();

  function payload(e: JourneyEventInput): Record<string, unknown> | null {
    if (e.type === "page") return { path: e.path };
    if (e.type === "app") return { appId: e.appId, action: e.action };
    const norm = normalizeSafariUrl(e.url); // R-20 : host recalculé depuis l'URL, valeur client ignorée
    if (!norm) return null;
    const title = e.title === null ? null : e.title.replace(/\s+/g, " ").trim().slice(0, SAFARI_TITLE_MAX) || null;
    return { url: norm.url, host: norm.host, title, embeddable: e.embeddable, reason: e.reason };
  }

  return {
    /** Visite déjà vérifiée (R-19). Plafond de 500 événements par session : le surplus est ignoré. */
    record(visit: { id: string; createdAt: string }, events: JourneyEventInput[]): number {
      return db.transaction(() => {
        const room = MAX_EVENTS_PER_SESSION - (countFor.get(visit.id) as { n: number }).n;
        if (room <= 0) return 0;
        const start = Date.parse(visit.createdAt);
        const nowMs = now().getTime();
        const createdAt = now().toISOString();
        let stored = 0;
        for (const e of events.slice(0, room)) {
          const data = payload(e);
          if (!data) continue;
          insert.run(visit.id, e.type, clampAt(e.at, start, nowMs), JSON.stringify(data), createdAt);
          stored++;
        }
        return stored;
      })();
    },

    /** Événements chronologiques, commandes du Terminal fusionnées. */
    eventsFor(visitId: string): JourneyEvent[] {
      const own = (selectFor.all(visitId) as EventRow[]).map((r) => ({ type: r.type, at: r.at, ...JSON.parse(r.data_json) }) as JourneyEvent);
      const commands = (commandsFor.all(visitId) as { input: string; resolved: string | null; created_at: string }[]).map(
        (c): JourneyEvent => ({ type: "command", at: c.created_at, input: c.input, resolved: c.resolved }),
      );
      return [...own, ...commands].sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
    },

    /** Conservation `historyRetentionDays`. */
    purgeOlderThan(days: number): number {
      const limit = new Date(now().getTime() - days * DAY_MS).toISOString();
      return db.prepare("DELETE FROM journey_events WHERE created_at < ?").run(limit).changes;
    },
  };
}

export type JourneyService = ReturnType<typeof createJourneyService>;

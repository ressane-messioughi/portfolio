import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { truncateIp } from "../utils/ipRanges.js";
import type { GeoLookup } from "../utils/geoip.js";
import type { Db } from "../db/connection.js";
import {
  DURATION_STORED_MAX,
  STATS_MAX_DAYS,
  VISIT_BROWSERS,
  VISIT_LAYOUTS,
  type CreateVisitInput,
  type VisitDeleteQuery,
  type VisitFilters,
  type VisitLayout,
  type VisitListQuery,
  type VisitStatsQuery,
} from "../schemas/visits.js";
import { validationError } from "../utils/HttpError.js";
import { addDays, startOfZonedDay, today } from "../utils/today.js";
import { browserFamily, type BrowserFamily } from "../utils/userAgent.js";
import { paginate, type Paginated } from "./pagination.js";

// API v1.10 §6 undecies — mesure d'audience ; v1.13 : IP et localisation approximative stockées (décision utilisateur), jamais le user-agent.

export type Visit = {
  id: string;
  day: string;
  createdAt: string;
  visitor: string | null;
  path: string;
  referrerHost: string | null;
  layout: VisitLayout;
  browser: BrowserFamily;
  lang: string | null;
  durationSec: number | null;
  /** v1.13 : IP réelle (derrière Nginx), localisation approximative, nom donné par l'admin. */
  ip: string | null;
  location: { city: string | null; region: string | null; country: string | null; latitude: number | null; longitude: number | null } | null;
  label: string | null;
};

export type VisitSummary = { total: number; today: number; since: string };

type Series = { period: string; visitors: number | null; visits: number; avgDurationSec: number | null };
export type VisitStats = {
  from: string;
  to: string;
  granularity: "day" | "week";
  series: Series[];
  topPages: { path: string; visits: number }[];
  topReferrers: { host: string | null; visits: number }[];
  layouts: Record<VisitLayout, number>;
  browsers: Record<BrowserFamily, number>;
  totals: { visits: number; visitors: number; avgDurationSec: number | null };
};

type VisitRow = {
  id: string;
  day: string;
  created_at: string;
  visitor_hash: string | null;
  path: string;
  referrer_host: string | null;
  layout: VisitLayout;
  browser: BrowserFamily;
  lang: string | null;
  duration_sec: number | null;
  ip: string | null;
  geo_city: string | null;
  geo_region: string | null;
  geo_country: string | null;
  geo_lat: number | null;
  geo_lon: number | null;
  label: string | null;
};

const toVisit = (row: VisitRow): Visit => ({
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
  ip: row.ip,
  location:
    row.geo_city || row.geo_region || row.geo_country || row.geo_lat !== null
      ? { city: row.geo_city, region: row.geo_region, country: row.geo_country, latitude: row.geo_lat, longitude: row.geo_lon }
      : null,
  label: row.label,
});

const SUMMARY_TTL_MS = 60_000;
const DAY_MS = 24 * 60 * 60 * 1000;
const TOP_LIMIT = 10;
/** R-06 : visiteurs distincts au plus par IP tronquée et par jour. */
export const MAX_VISITORS_PER_IP = 5;

/** Instant arrondi à la minute (R-01). */
const toMinute = (d: Date): string => new Date(Math.floor(d.getTime() / 60_000) * 60_000).toISOString();

/** Hôte normalisé : minuscules, points finaux et `www.` retirés. */
const normalizeHost = (host: string): string => host.toLowerCase().replace(/\.+$/, "").replace(/^www\./, "");

/** Sous-étiquette principale BCP 47 ("fr-FR" → "fr"), ou null. */
export function primaryLang(lang: string | null): string | null {
  if (lang === null) return null;
  const primary = lang.trim().split(/[-_]/)[0]!.toLowerCase();
  return /^[a-z]{2,3}$/.test(primary) ? primary : null;
}

/** "YYYY-MM-DD" − n mois (jour borné à la fin du mois). */
export function subtractMonths(date: string, months: number): string {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  const index = y * 12 + (m - 1) - months;
  const year = Math.floor(index / 12);
  const month = index - year * 12;
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, month, Math.min(d, lastDay))).toISOString().slice(0, 10);
}

/** Lundi (semaine ISO) de la date "YYYY-MM-DD". */
export function isoWeekMonday(date: string): string {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0 = dimanche
  return addDays(date, -((dow + 6) % 7));
}

const daysBetween = (from: string, to: string): number =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);

const zeroRecord = <K extends string>(keys: readonly K[]): Record<K, number> =>
  Object.fromEntries(keys.map((k) => [k, 0])) as Record<K, number>;

const average = (sum: number, count: number): number | null => (count === 0 ? null : Math.round(sum / count));

export type VisitRequestContext = { ip: string; userAgent: string };

export function createVisitService(
  db: Db,
  opts: { timezone: string; portfolioOrigins: string[]; now?: () => Date; geo?: GeoLookup },
) {
  const now = opts.now ?? (() => new Date());
  const currentDay = (): string => today(opts.timezone, now());
  const ownHosts = new Set(
    opts.portfolioOrigins.flatMap((o) => {
      try {
        return [normalizeHost(new URL(o).hostname)];
      } catch {
        return [];
      }
    }),
  );

  const aggregatePast = db.prepare(
    `INSERT INTO visit_daily (day, visitors)
       SELECT day, COUNT(DISTINCT visitor_hash) FROM visits WHERE day < ? AND visitor_hash IS NOT NULL GROUP BY day
     ON CONFLICT (day) DO UPDATE SET visitors = visitors + excluded.visitors`,
  );
  const forgetPast = db.prepare("UPDATE visits SET visitor_hash = NULL WHERE day < ? AND visitor_hash IS NOT NULL");
  const selectVisit = db.prepare("SELECT * FROM visits WHERE id = ?");
  const seenToday = db.prepare("SELECT 1 FROM visits WHERE day = ? AND visitor_hash = ? LIMIT 1");
  const insertVisit = db.prepare(
    `INSERT INTO visits (id, day, created_at, visitor_hash, path, referrer_host, layout, browser, lang, duration_sec,
                         ip, geo_city, geo_region, geo_country, geo_lat, geo_lon)
     VALUES (@id, @day, @createdAt, @visitorHash, @path, @referrerHost, @layout, @browser, @lang, NULL,
             @ip, @geoCity, @geoRegion, @geoCountry, @geoLat, @geoLon)`,
  );
  const selectTotals = db.prepare("SELECT total, since FROM visit_totals WHERE id = 1");
  const ensureTotals = db.prepare("INSERT OR IGNORE INTO visit_totals (id, total, since) VALUES (1, 0, ?)");
  const setSince = db.prepare("UPDATE visit_totals SET since = ? WHERE id = 1 AND since IS NULL");
  const incrementTotal = db.prepare("UPDATE visit_totals SET total = total + 1 WHERE id = 1");
  const resetTotals = db.prepare("UPDATE visit_totals SET total = 0, since = ? WHERE id = 1");
  const countToday = db.prepare("SELECT COUNT(DISTINCT visitor_hash) AS n FROM visits WHERE day = ?");
  const endVisit = db.prepare(
    `UPDATE visits SET duration_sec = MAX(COALESCE(duration_sec, 0), @duration)
      WHERE id = @id AND created_at >= @since`,
  );
  const purgeBefore = db.prepare("DELETE FROM visits WHERE day < ?");

  let summaryCache: { at: number; value: VisitSummary } | null = null;

  /**
   * État du jour, EN MÉMOIRE seulement (R-02) : sel aléatoire, empreintes complètes des visites (R-19) et visiteurs par
   * IP tronquée (R-06). Régénéré à minuit APP_TIMEZONE et à chaque démarrage.
   */
  let state: { day: string; salt: Buffer; fingerprints: Map<string, string>; ipVisitors: Map<string, string[]> } | null = null;

  /** R-01 : visiteurs uniques des jours passés agrégés dans `visit_daily`, puis `visitor` effacé. */
  function reducePastDays(day: string): void {
    db.transaction(() => {
      aggregatePast.run(day);
      forgetPast.run(day);
    })();
  }

  function dayState() {
    const day = currentDay();
    if (!state || state.day !== day) {
      reducePastDays(day);
      state = { day, salt: randomBytes(32), fingerprints: new Map(), ipVisitors: new Map() };
    }
    return state;
  }

  const hmac = (salt: Buffer, value: string): string => createHmac("sha256", salt).update(value).digest().subarray(0, 16).toString("hex");
  const fingerprintOf = (ctx: VisitRequestContext): string => hmac(dayState().salt, `${ctx.ip}\n${ctx.userAgent}`);

  function totalsRow(): { total: number; since: string } {
    const day = currentDay();
    ensureTotals.run(day);
    setSince.run(day);
    return selectTotals.get() as { total: number; since: string };
  }

  /** Domaine du référent ; null si absent, invalide, non http(s) ou du portfolio lui-même. */
  function referrerHost(referrer: string | null): string | null {
    if (!referrer) return null;
    let url: URL;
    try {
      url = new URL(referrer);
    } catch {
      return null;
    }
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    const host = normalizeHost(url.hostname);
    if (host === "" || host.length > 253 || ownHosts.has(host)) return null;
    return host;
  }

  function filterWhere(filters: VisitFilters): { sql: string; params: Record<string, unknown> } {
    const where: string[] = [];
    const params: Record<string, unknown> = {};
    if (filters.from) {
      where.push("day >= @from");
      params.from = filters.from;
    }
    if (filters.to) {
      where.push("day <= @to");
      params.to = filters.to;
    }
    if (filters.path !== undefined) {
      where.push("path = @path");
      params.path = filters.path;
    }
    if (filters.layout) {
      where.push("layout = @layout");
      params.layout = filters.layout;
    }
    if (filters.browser) {
      where.push("browser = @browser");
      params.browser = filters.browser;
    }
    if (filters.referrer !== undefined) {
      if (filters.referrer === "direct") where.push("referrer_host IS NULL");
      else {
        where.push("referrer_host = @referrer");
        params.referrer = normalizeHost(filters.referrer);
      }
    }
    return { sql: where.length ? `WHERE ${where.join(" AND ")}` : "", params };
  }

  return {
    /** Démarrage : nouveau sel, jours passés réduits (R-01), compteur agrégé initialisé. */
    init(): void {
      state = null;
      dayState();
      totalsRow();
    },

    /** Rotation (minuit APP_TIMEZONE) : nouveau sel, empreintes oubliées, jours passés réduits. */
    rotate(): void {
      dayState();
    },

    /**
     * R-19 : visite de moins de 24 h dont l'empreinte complète (IP + UA, sel du jour) est celle de la requête ;
     * sinon null (écriture ignorée, 204).
     */
    verify(visitId: string, ctx: VisitRequestContext): Visit | null {
      const expected = dayState().fingerprints.get(visitId);
      if (expected === undefined || expected !== fingerprintOf(ctx)) return null;
      const row = selectVisit.get(visitId) as VisitRow | undefined;
      if (!row || Date.parse(row.created_at) < now().getTime() - DAY_MS) return null;
      return toVisit(row);
    },

    /** Visite connue en base (quelle que soit l'empreinte) ? */
    exists: (visitId: string): boolean => selectVisit.get(visitId) !== undefined,

    /** Délai (ms) jusqu'au prochain minuit APP_TIMEZONE. */
    msUntilNextDay(): number {
      const next = startOfZonedDay(addDays(currentDay(), 1), opts.timezone).getTime();
      return Math.max(1000, next - now().getTime());
    },

    record(input: CreateVisitInput, ctx: VisitRequestContext): string {
      const st = dayState();
      const fingerprint = fingerprintOf(ctx);
      // R-06 : au-delà de 5 visiteurs pour une même IP tronquée, rattaché au 5e.
      const ipKey = hmac(st.salt, `ip\n${truncateIp(ctx.ip) ?? ctx.ip}`);
      const known = st.ipVisitors.get(ipKey) ?? [];
      let visitorHash = fingerprint;
      if (!known.includes(fingerprint)) {
        if (known.length >= MAX_VISITORS_PER_IP) visitorHash = known[MAX_VISITORS_PER_IP - 1]!;
        else known.push(fingerprint);
      }
      st.ipVisitors.set(ipKey, known);
      const geo = ctx.ip && opts.geo ? opts.geo(ctx.ip) : null;
      return db.transaction(() => {
        const day = st.day;
        totalsRow();
        if (seenToday.get(day, visitorHash) === undefined) incrementTotal.run();
        const id = randomUUID();
        st.fingerprints.set(id, fingerprint);
        insertVisit.run({
          id,
          day,
          createdAt: toMinute(now()),
          visitorHash,
          path: input.path,
          referrerHost: referrerHost(input.referrer),
          layout: input.layout,
          browser: browserFamily(ctx.userAgent),
          lang: primaryLang(input.lang),
          ip: ctx.ip ? ctx.ip.replace(/^::ffff:/, "").slice(0, 64) : null,
          geoCity: geo?.city ?? null,
          geoRegion: geo?.region ?? null,
          geoCountry: geo?.country ?? null,
          geoLat: geo?.latitude ?? null,
          geoLon: geo?.longitude ?? null,
        });
        return id;
      })();
    },

    /** Beacon de fin (visite déjà vérifiée) : plus grande valeur gardée, bornée à 14 400 s. */
    /** v1.13 : nom donné par l'admin (null = effacer). */
    rename(id: string, label: string | null): Visit | null {
      const info = db.prepare("UPDATE visits SET label = ? WHERE id = ?").run(label, id);
      if (info.changes === 0) return null;
      return toVisit(selectVisit.get(id) as VisitRow);
    },

    end(id: string, durationSec: number): void {
      endVisit.run({
        id,
        duration: Math.min(durationSec, DURATION_STORED_MAX),
        since: new Date(now().getTime() - DAY_MS).toISOString(),
      });
    },

    /** v1.12 : `visit_totals` remis à zéro (`since` = aujourd'hui) ; `visits` et `visit_daily` intacts. */
    resetTotal(): { total: number; since: string } {
      summaryCache = null;
      return db.transaction(() => {
        totalsRow();
        const since = currentDay();
        resetTotals.run(since);
        return { total: 0, since };
      })();
    },

    summary(): VisitSummary {
      const at = now().getTime();
      if (summaryCache && at - summaryCache.at < SUMMARY_TTL_MS && at >= summaryCache.at) return summaryCache.value;
      dayState();
      const totals = totalsRow();
      const value: VisitSummary = {
        total: totals.total,
        today: (countToday.get(currentDay()) as { n: number }).n,
        since: totals.since,
      };
      summaryCache = { at, value };
      return value;
    },

    list(query: VisitListQuery): Paginated<Visit> {
      const { sql, params } = filterWhere(query);
      const { n } = db.prepare(`SELECT COUNT(*) AS n FROM visits ${sql}`).get(params) as { n: number };
      const rows = db
        .prepare(`SELECT * FROM visits ${sql} ORDER BY created_at DESC, rowid DESC LIMIT @limit OFFSET @offset`)
        .all({ ...params, limit: query.limit, offset: (query.page - 1) * query.limit }) as VisitRow[];
      return paginate(rows.map(toVisit), query.page, query.limit, n);
    },

    *iterate(filters: VisitFilters): Generator<Visit> {
      const { sql, params } = filterWhere(filters);
      const stmt = db.prepare(`SELECT * FROM visits ${sql} ORDER BY created_at DESC, rowid DESC`);
      for (const row of stmt.iterate(params) as Iterable<VisitRow>) yield toVisit(row);
    },

    stats(query: VisitStatsQuery): VisitStats {
      const to = query.to ?? (query.from && query.from > currentDay() ? query.from : currentDay());
      const from = query.from ?? addDays(to, -29);
      if (daysBetween(from, to) >= STATS_MAX_DAYS) {
        throw validationError([{ path: "from", message: `Période de ${STATS_MAX_DAYS} jours au plus.` }]);
      }
      const { sql, params } = filterWhere({ ...query, from, to });
      dayState();
      const day0 = currentDay();
      const filtered = query.path !== undefined || query.layout !== undefined || query.browser !== undefined || query.referrer !== undefined;
      const pastVisitors = new Map(
        (db.prepare("SELECT day, visitors FROM visit_daily WHERE day >= ? AND day <= ?").all(from, to) as { day: string; visitors: number }[]).map(
          (r) => [r.day, r.visitors],
        ),
      );
      /** R-01 : jour courant = hachés distincts ; jours passés = `visit_daily` sans filtre, inconnu (null) avec filtre. */
      const visitorsOf = (day: string, distinctToday: number): number | null =>
        day === day0 ? distinctToday : filtered ? null : (pastVisitors.get(day) ?? 0);

      const daily = db
        .prepare(
          `SELECT day, COUNT(*) AS visits, COUNT(DISTINCT visitor_hash) AS visitors,
                  COALESCE(SUM(duration_sec), 0) AS dsum, COUNT(duration_sec) AS dcount
             FROM visits ${sql} GROUP BY day`,
        )
        .all(params) as { day: string; visits: number; visitors: number; dsum: number; dcount: number }[];

      const granularity = query.granularity;
      const periodOf = (day: string): string => (granularity === "week" ? isoWeekMonday(day) : day);
      type Bucket = { visits: number; visitors: number | null; dsum: number; dcount: number };
      const buckets = new Map<string, Bucket>();
      const step = granularity === "week" ? 7 : 1;
      for (let p = periodOf(from); p <= to; p = addDays(p, step)) buckets.set(p, { visits: 0, visitors: 0, dsum: 0, dcount: 0 });
      const totals = { visits: 0, visitors: 0, dsum: 0, dcount: 0 };
      const dailyByDay = new Map(daily.map((d) => [d.day, d]));
      // Chaque jour de la plage (y compris sans visite filtrée) : visiteurs selon R-01.
      for (let day = from; day <= to; day = addDays(day, 1)) {
        const d = dailyByDay.get(day);
        const visitors = visitorsOf(day, d?.visitors ?? 0);
        const b = buckets.get(periodOf(day));
        if (b) {
          b.visits += d?.visits ?? 0;
          b.dsum += d?.dsum ?? 0;
          b.dcount += d?.dcount ?? 0;
          b.visitors = b.visitors === null || visitors === null ? null : b.visitors + visitors;
        }
        totals.visits += d?.visits ?? 0;
        totals.dsum += d?.dsum ?? 0;
        totals.dcount += d?.dcount ?? 0;
        totals.visitors += visitors ?? 0;
      }

      const topPages = db
        .prepare(`SELECT path, COUNT(*) AS visits FROM visits ${sql} GROUP BY path ORDER BY visits DESC, path ASC LIMIT ${TOP_LIMIT}`)
        .all(params) as { path: string; visits: number }[];
      const topReferrers = (
        db
          .prepare(
            `SELECT referrer_host AS host, COUNT(*) AS visits FROM visits ${sql}
              GROUP BY referrer_host ORDER BY visits DESC, referrer_host ASC LIMIT ${TOP_LIMIT}`,
          )
          .all(params) as { host: string | null; visits: number }[]
      ).map((r) => ({ host: r.host, visits: r.visits }));

      const layouts = zeroRecord(VISIT_LAYOUTS);
      for (const r of db.prepare(`SELECT layout AS k, COUNT(*) AS n FROM visits ${sql} GROUP BY layout`).all(params) as { k: VisitLayout; n: number }[]) {
        if (r.k in layouts) layouts[r.k] = r.n;
      }
      const browsers = zeroRecord(VISIT_BROWSERS);
      for (const r of db.prepare(`SELECT browser AS k, COUNT(*) AS n FROM visits ${sql} GROUP BY browser`).all(params) as { k: BrowserFamily; n: number }[]) {
        if (r.k in browsers) browsers[r.k] = r.n;
      }

      return {
        from,
        to,
        granularity,
        series: [...buckets.entries()].map(([period, b]) => ({
          period,
          visitors: b.visitors,
          visits: b.visits,
          avgDurationSec: average(b.dsum, b.dcount),
        })),
        topPages,
        topReferrers,
        layouts,
        browsers,
        totals: { visits: totals.visits, visitors: totals.visitors, avgDurationSec: average(totals.dsum, totals.dcount) },
      };
    },

    remove(query: VisitDeleteQuery): number {
      summaryCache = null;
      if (query.all) {
        return db.transaction(() => {
          const deleted = db.prepare("DELETE FROM visits").run().changes;
          db.prepare("DELETE FROM visit_daily").run();
          if (query.totals) {
            totalsRow();
            resetTotals.run(currentDay());
          }
          return deleted;
        })();
      }
      const where: string[] = [];
      const params: Record<string, unknown> = {};
      if (query.from) {
        where.push("day >= @from");
        params.from = query.from;
      }
      if (query.to) {
        where.push("day <= @to");
        params.to = query.to;
      }
      return db.transaction(() => {
        db.prepare(`DELETE FROM visit_daily WHERE ${where.join(" AND ")}`).run(params);
        return db.prepare(`DELETE FROM visits WHERE ${where.join(" AND ")}`).run(params).changes;
      })();
    },

    /** Conservation : visites antérieures à aujourd'hui − `retentionMonths` mois supprimées. */
    purgeExpired(retentionMonths: number): number {
      summaryCache = null;
      const limit = subtractMonths(currentDay(), retentionMonths);
      db.prepare("DELETE FROM visit_daily WHERE day < ?").run(limit);
      return purgeBefore.run(limit).changes;
    },
  };
}

export type VisitService = ReturnType<typeof createVisitService>;

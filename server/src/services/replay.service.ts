import { gunzipSync } from "node:zlib";
import type { Db } from "../db/connection.js";
import { HttpError, validationError } from "../utils/HttpError.js";

// API v1.10 §6 duodecies — replay rrweb : chunks gzip stockés tels que reçus, structure bornée (R-24), plafonds (R-16, R-17).

export const CHUNK_MAX_BYTES = 256 * 1024;
export const CHUNK_MAX_DECOMPRESSED = 4 * 1024 * 1024; // R-18
export const SESSION_MAX_BYTES = 2 * 1024 * 1024;
export const SESSION_MAX_DECOMPRESSED = 32 * 1024 * 1024; // R-16
export const SESSION_MAX_MS = 30 * 60 * 1000;
export const PAGE_MAX_DECOMPRESSED = 8 * 1024 * 1024; // R-16 : lecture paginée
const MAX_EVENTS = 5000;
const MAX_DEPTH = 64;
const MAX_VALUES = 200_000;
const MAX_STRING = 1024 * 1024;
const DAY_MS = 24 * 60 * 60 * 1000;
const MB = 1024 * 1024;

const invalid = (message: string): HttpError => validationError([{ path: "body", message }]);
export const replayLimitError = (): HttpError =>
  new HttpError(409, "REPLAY_LIMIT_REACHED", "Plafond du replay atteint pour cette session (2 Mo ou 30 min).");

const isPlainObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** R-24 : profondeur, nombre de valeurs, longueur des chaînes, et aucun `<meta http-equiv>`. Parcours itératif. */
function checkStructure(root: unknown): void {
  const stack: { v: unknown; depth: number }[] = [{ v: root, depth: 1 }];
  let values = 0;
  while (stack.length) {
    const { v, depth } = stack.pop()!;
    if (++values > MAX_VALUES) throw invalid(`Au plus ${MAX_VALUES} valeurs par chunk.`);
    if (depth > MAX_DEPTH) throw invalid(`Profondeur JSON de ${MAX_DEPTH} au plus.`);
    if (typeof v === "string") {
      if (v.length > MAX_STRING) throw invalid("Chaîne de 1 Mo au plus.");
      continue;
    }
    if (Array.isArray(v)) {
      for (const item of v) stack.push({ v: item, depth: depth + 1 });
      continue;
    }
    if (isPlainObject(v)) {
      if (typeof v.tagName === "string" && v.tagName.toLowerCase() === "meta" && isPlainObject(v.attributes)) {
        if (Object.keys(v.attributes).some((k) => k.toLowerCase() === "http-equiv")) throw invalid("Balise meta http-equiv refusée.");
      }
      for (const [key, item] of Object.entries(v)) {
        if (key.length > MAX_STRING) throw invalid("Chaîne de 1 Mo au plus.");
        stack.push({ v: item, depth: depth + 1 });
      }
    }
  }
}

/** Décompression bornée (413 au-delà de 4 Mo) puis validation : tableau de 1..5000 `{ type 0..6, timestamp, data: objet }`. */
export function decodeChunk(body: Buffer): { events: { type: number; timestamp: number }[]; raw: Buffer } {
  let raw: Buffer;
  try {
    raw = gunzipSync(body, { maxOutputLength: CHUNK_MAX_DECOMPRESSED });
  } catch (err) {
    if ((err as { code?: string }).code === "ERR_BUFFER_TOO_LARGE" || err instanceof RangeError) {
      throw new HttpError(413, "PAYLOAD_TOO_LARGE", "Chunk trop volumineux une fois décompressé (4 Mo maximum).");
    }
    throw invalid("Corps gzip attendu.");
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw.toString("utf8"));
  } catch {
    throw invalid("JSON invalide.");
  }
  if (!Array.isArray(parsed) || parsed.length < 1 || parsed.length > MAX_EVENTS) {
    throw invalid(`Tableau de 1 à ${MAX_EVENTS} événements attendu.`);
  }
  for (const e of parsed) {
    if (
      !isPlainObject(e) ||
      !Number.isInteger(e.type) ||
      (e.type as number) < 0 ||
      (e.type as number) > 6 ||
      typeof e.timestamp !== "number" ||
      !Number.isFinite(e.timestamp) ||
      !isPlainObject(e.data)
    ) {
      throw invalid("Événement attendu : { type: 0..6, timestamp: nombre, data: objet }.");
    }
  }
  checkStructure(parsed);
  return { events: parsed as { type: number; timestamp: number }[], raw };
}

export type ReplayMeta = { sizeBytes: number; durationMs: number; chunks: number };
type ChunkRow = { seq: number; data: Buffer; size_bytes: number; created_at: string };

export function createReplayService(db: Db, opts: { now?: () => Date } = {}) {
  const now = opts.now ?? (() => new Date());
  const hasSeq = db.prepare("SELECT 1 FROM replay_chunks WHERE visit_id = ? AND seq = ?");
  const usage = db.prepare(
    "SELECT COUNT(*) AS chunks, COALESCE(SUM(size_bytes), 0) AS size, COALESCE(SUM(raw_bytes), 0) AS raw, MIN(created_at) AS firstAt FROM replay_chunks WHERE visit_id = ?",
  );
  const insert = db.prepare(
    `INSERT INTO replay_chunks (visit_id, seq, data, size_bytes, raw_bytes, first_ts, last_ts, created_at)
     VALUES (@visitId, @seq, @data, @size, @raw, @firstTs, @lastTs, @createdAt)`,
  );
  const meta = db.prepare(
    `SELECT COUNT(*) AS chunks, COALESCE(SUM(size_bytes), 0) AS sizeBytes, MIN(first_ts) AS firstTs, MAX(last_ts) AS lastTs,
            MIN(created_at) AS startedAt
       FROM replay_chunks WHERE visit_id = ?`,
  );
  const page = db.prepare("SELECT seq, data, size_bytes, created_at FROM replay_chunks WHERE visit_id = ? AND seq >= ? ORDER BY seq ASC");
  const capped = new Set<string>(); // sessions ayant atteint un plafond (mémoire ; le contrôle de taille reste en base)
  const removeFor = db.prepare("DELETE FROM replay_chunks WHERE visit_id = ?");
  const totalSize = db.prepare("SELECT COALESCE(SUM(size_bytes), 0) AS n FROM replay_chunks");
  const oldestSessions = db.prepare(
    "SELECT visit_id, SUM(size_bytes) AS size FROM replay_chunks WHERE visit_id <> ? GROUP BY visit_id ORDER BY MIN(created_at) ASC",
  );

  return {
    /**
     * Ingestion (visite déjà vérifiée, R-19). `seq` déjà reçu → sans effet. Plafonds par session → 409 ;
     * quota global dépassé → purge des sessions les plus anciennes jusqu'à 90 % (R-17).
     */
    ingest(visitId: string, seq: number, body: Buffer, quotaMb: number): void {
      if (hasSeq.get(visitId, seq)) return;
      if (capped.has(visitId)) throw replayLimitError();
      const used = usage.get(visitId) as { chunks: number; size: number; raw: number; firstAt: string | null };
      if (used.size >= SESSION_MAX_BYTES || (used.firstAt && now().getTime() - Date.parse(used.firstAt) > SESSION_MAX_MS)) {
        throw replayLimitError();
      }
      const { events, raw } = decodeChunk(body);
      if (used.size + body.length > SESSION_MAX_BYTES || used.raw + raw.length > SESSION_MAX_DECOMPRESSED) {
        if (capped.size >= 10_000) capped.clear(); // borne mémoire ; les plafonds restent vérifiés en base
        capped.add(visitId); // plafond atteint : la session est close (« refus ensuite »)
        throw replayLimitError();
      }
      const stamps = events.map((e) => e.timestamp);
      db.transaction(() => {
        insert.run({
          visitId,
          seq,
          data: body,
          size: body.length,
          raw: raw.length,
          firstTs: Math.min(...stamps),
          lastTs: Math.max(...stamps),
          createdAt: now().toISOString(),
        });
        this.enforceQuota(quotaMb, visitId);
      })();
    },

    /** R-17 : au-delà du quota, sessions entières les plus anciennes supprimées jusqu'à 90 %. */
    enforceQuota(quotaMb: number, keep = ""): number {
      let total = (totalSize.get() as { n: number }).n;
      if (total <= quotaMb * MB) return 0;
      const target = quotaMb * MB * 0.9;
      let removed = 0;
      for (const s of oldestSessions.all(keep) as { visit_id: string; size: number }[]) {
        if (total <= target) break;
        removed += removeFor.run(s.visit_id).changes;
        total -= s.size;
      }
      return removed;
    },

    metaFor(visitId: string): ReplayMeta | null {
      const m = meta.get(visitId) as { chunks: number; sizeBytes: number; firstTs: number | null; lastTs: number | null };
      if (m.chunks === 0) return null;
      return { sizeBytes: m.sizeBytes, durationMs: Math.max(0, (m.lastTs ?? 0) - (m.firstTs ?? 0)), chunks: m.chunks };
    },

    /** Lecture paginée (R-16) : chunks décompressés depuis `fromSeq`, ≤ 8 Mo par réponse (au moins un chunk). */
    read(visitId: string, fromSeq: number) {
      const m = meta.get(visitId) as { chunks: number; sizeBytes: number; firstTs: number | null; lastTs: number | null; startedAt: string };
      if (m.chunks === 0) return null;
      const events: unknown[] = [];
      let budget = 0;
      let nextSeq: number | null = null;
      for (const row of page.iterate(visitId, fromSeq) as Iterable<ChunkRow>) {
        const raw = gunzipSync(row.data, { maxOutputLength: CHUNK_MAX_DECOMPRESSED });
        if (budget > 0 && budget + raw.length > PAGE_MAX_DECOMPRESSED) {
          nextSeq = row.seq;
          break;
        }
        budget += raw.length;
        events.push(...(JSON.parse(raw.toString("utf8")) as unknown[]));
      }
      return {
        sessionId: visitId,
        startedAt: m.startedAt,
        durationMs: Math.max(0, (m.lastTs ?? 0) - (m.firstTs ?? 0)),
        sizeBytes: m.sizeBytes,
        events,
        nextSeq,
      };
    },

    remove: (visitId: string): number => {
      capped.delete(visitId);
      return removeFor.run(visitId).changes;
    },

    purgeOlderThan(days: number): number {
      const limit = new Date(now().getTime() - days * DAY_MS).toISOString();
      return db.prepare("DELETE FROM replay_chunks WHERE created_at < ?").run(limit).changes;
    },
  };
}

export type ReplayService = ReturnType<typeof createReplayService>;

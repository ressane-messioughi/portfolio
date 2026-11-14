import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { Db } from "../db/connection.js";
import type { VoiceSettings } from "../schemas/settings.js";
import { VOICE_CONSENT_VERSION, VOICE_MAX_UNREAD, VOICE_QUOTA_BYTES, type VoiceFields } from "../schemas/voice.js";
import { HttpError, notFoundError, validationError } from "../utils/HttpError.js";
import type { Logger } from "../utils/logger.js";
import { buildVoiceEmail, type Mailer } from "./mailer.js";

/** API v1.12 §6 quindecies. */
export type VoiceMime = "audio/webm" | "audio/ogg" | "audio/mp4";
export type VoiceMessage = {
  id: number;
  name: string | null;
  email: string | null;
  durationSec: number;
  sizeBytes: number;
  mime: VoiceMime;
  listened: boolean;
  createdAt: string;
  /** R-68 */
  consentAt: string;
  consentVersion: number;
};

type Row = {
  id: number;
  file: string;
  mime: VoiceMime;
  size_bytes: number;
  duration_sec: number;
  name: string | null;
  email: string | null;
  listened: number;
  created_at: string;
  consent_at: string | null;
  consent_version: number;
};

const toMessage = (r: Row): VoiceMessage => ({
  id: r.id,
  name: r.name,
  email: r.email,
  durationSec: r.duration_sec,
  sizeBytes: r.size_bytes,
  mime: r.mime,
  listened: r.listened === 1,
  createdAt: r.created_at,
  consentAt: r.consent_at ?? r.created_at,
  consentVersion: r.consent_version,
});

/** R-64 : type et extension déduits des octets uniquement (le type déclaré par le client est ignoré). */
const EXTENSION: Record<VoiceMime, string> = { "audio/webm": "webm", "audio/ogg": "ogg", "audio/mp4": "m4a" };

/**
 * S-25 : marques ISO-BMFF (`ftyp`, octets 8–11). `M4A ` = audio ; les marques génériques (Safari MediaRecorder :
 * iso5, isom, mp42…) ne sont admises que si le fichier déclare une piste audio (`hdlr` de type `soun`).
 */
const AUDIO_BRANDS = new Set(["M4A "]);
const GENERIC_BRANDS = new Set(["mp42", "isom", "iso5", "iso6", "dash"]);

/** Boîte `hdlr` (taille, "hdlr", version/flags, pre_defined, handler_type) dont le type est "soun". */
function hasAudioTrack(buf: Buffer): boolean {
  for (let i = buf.indexOf("hdlr", 4, "latin1"); i !== -1; i = buf.indexOf("hdlr", i + 4, "latin1")) {
    if (i + 16 <= buf.length && buf.toString("latin1", i + 12, i + 16) === "soun") return true;
  }
  return false;
}

/** EBML : DocType (élément `42 82`, taille VINT d'un octet) égal à "webm" dans les 64 premiers octets. */
function isWebm(head: Buffer): boolean {
  if (head.length < 4 || head[0] !== 0x1a || head[1] !== 0x45 || head[2] !== 0xdf || head[3] !== 0xa3) return false;
  const limit = Math.min(head.length, 64);
  for (let i = 4; i + 2 < limit; i += 1) {
    if (head[i] !== 0x42 || head[i + 1] !== 0x82) continue;
    const size = head[i + 2]!;
    if ((size & 0x80) === 0) return false; // taille sur plusieurs octets : jamais produite pour "webm"
    const len = size & 0x7f;
    const start = i + 3;
    return start + len <= head.length && head.toString("latin1", start, start + len) === "webm";
  }
  return false;
}

/** Ogg : première page (`OggS`, version 0, début de flux) dont le premier paquet est `OpusHead` ou `\x01vorbis`. */
function isOgg(head: Buffer): boolean {
  if (head.length < 28 || head.toString("latin1", 0, 4) !== "OggS" || head[4] !== 0) return false;
  if ((head[5]! & 0x02) === 0) return false; // drapeau « beginning of stream »
  const start = 27 + head[26]!;
  if (head.length < start + 8) return false;
  return head.toString("latin1", start, start + 8) === "OpusHead" || head.toString("latin1", start, start + 7) === "\x01vorbis";
}

/** MP4 : boîte `ftyp` à l'octet 4 ; marque audio, ou marque générique avec piste audio. */
function isMp4(buf: Buffer): boolean {
  if (buf.length < 12 || buf.toString("latin1", 4, 8) !== "ftyp") return false;
  const brand = buf.toString("latin1", 8, 12);
  return AUDIO_BRANDS.has(brand) || (GENERIC_BRANDS.has(brand) && hasAudioTrack(buf));
}

/** Type déduit des octets (R-64, S-25) ; null = refus 415. `buf` = fichier complet (≤ 2 Mo). */
export function sniffVoiceMime(buf: Buffer): VoiceMime | null {
  const head = buf.subarray(0, 512);
  if (isWebm(head)) return "audio/webm";
  if (isOgg(head)) return "audio/ogg";
  if (isMp4(buf)) return "audio/mp4";
  return null;
}

const unsupported = () =>
  new HttpError(415, "UNSUPPORTED_MEDIA_TYPE", "Format audio non autorisé. Formats acceptés : WebM, Ogg, MP4 (M4A).");

/** 429 + Retry-After 3600 (plafond de messages non écoutés ou quota disque). */
export class VoiceFullError extends HttpError {
  readonly retryAfterSec = 3600;
  constructor(message: string) {
    super(429, "RATE_LIMITED", message);
  }
}

const FILE_PATTERN = /^[0-9a-f-]{36}\.(webm|ogg|m4a)$/;

export function createVoiceService(deps: {
  db: Db;
  mailer: Mailer;
  /** Dossier privé `<dossier de la base>/voice` (jamais sous /uploads). */
  dir: string;
  settings: () => VoiceSettings;
  adminUrl: string | null;
  logger?: Logger;
  now?: () => Date;
}) {
  const { db, dir } = deps;
  const now = () => (deps.now ?? (() => new Date()))();
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });

  const selectAll = db.prepare("SELECT * FROM voice_messages ORDER BY created_at DESC, id DESC");
  const selectById = db.prepare("SELECT * FROM voice_messages WHERE id = ?");
  const countUnread = db.prepare("SELECT COUNT(*) AS n FROM voice_messages WHERE listened = 0");
  const totalBytes = db.prepare("SELECT COALESCE(SUM(size_bytes), 0) AS n FROM voice_messages");
  const insert = db.prepare(
    `INSERT INTO voice_messages (file, mime, size_bytes, duration_sec, name, email, listened, created_at, consent_at, consent_version)
     VALUES (@file, @mime, @sizeBytes, @durationSec, @name, @email, 0, @now, @now, @consentVersion)`,
  );
  const setListened = db.prepare("UPDATE voice_messages SET listened = ? WHERE id = ?");
  const remove = db.prepare("DELETE FROM voice_messages WHERE id = ?");
  const selectExpired = db.prepare("SELECT id, file FROM voice_messages WHERE created_at < ?");
  const selectFiles = db.prepare("SELECT file FROM voice_messages");

  const find = (id: number): Row => {
    const row = selectById.get(id) as Row | undefined;
    if (!row) throw notFoundError("Message vocal introuvable.");
    return row;
  };
  const filePath = (file: string): string => {
    if (!FILE_PATTERN.test(file)) throw new Error("nom de fichier vocal inattendu");
    return path.join(dir, file);
  };
  /** Copie AAC (.m4a) d'un enregistrement WebM/Ogg, pour Safari qui ne lit pas ces formats. */
  const compatPath = (file: string): string => path.join(dir, "compat", file.replace(/\.(webm|ogg)$/, ".m4a"));
  const unlinkQuiet = (file: string) => {
    try {
      fs.rmSync(filePath(file), { force: true });
      fs.rmSync(compatPath(file), { force: true });
    } catch (err) {
      deps.logger?.error({ err }, "suppression d'un fichier vocal en échec");
    }
  };

  /** R-62 : plafonds globaux vérifiés AVANT la lecture du multipart (puis de nouveau, exactement, à l'insertion). */
  const assertCapacity = (incomingBytes: number): void => {
    if ((countUnread.get() as { n: number }).n >= VOICE_MAX_UNREAD) {
      throw new VoiceFullError("Trop de messages vocaux en attente d'écoute. Réessayez plus tard.");
    }
    if ((totalBytes.get() as { n: number }).n + incomingBytes > VOICE_QUOTA_BYTES) {
      throw new VoiceFullError("Espace de stockage des messages vocaux plein. Réessayez plus tard.");
    }
  };

  return {
    enabled: (): boolean => deps.settings().enabled,

    /** Pré-contrôle (avant multer) : 50 non écoutés, quota déjà atteint. */
    assertCapacity: (): void => assertCapacity(1),

    /** Pot de miel déjà traité par la route. Vérifie durée, format (octets magiques), plafonds ; écrit puis insère. */
    async submit(fields: VoiceFields, file: { buffer: Buffer; mimetype: string; size: number }): Promise<void> {
      const settings = deps.settings();
      if (fields.durationSec > settings.maxDurationSec) {
        throw validationError([{ path: "durationSec", message: `Durée maximale : ${settings.maxDurationSec} secondes.` }]);
      }
      const sniffed = sniffVoiceMime(file.buffer);
      if (!sniffed || file.size === 0) throw unsupported();

      const name = `${randomUUID()}.${EXTENSION[sniffed]}`;
      const target = filePath(name);
      db.transaction(() => {
        assertCapacity(file.size);
        // Écriture synchrone dans la transaction : aucun message sans fichier, aucun fichier sans ligne.
        fs.writeFileSync(target, file.buffer, { mode: 0o600, flag: "wx" });
        try {
          insert.run({
            file: name,
            mime: sniffed,
            sizeBytes: file.size,
            durationSec: fields.durationSec,
            name: fields.name,
            email: fields.email,
            now: now().toISOString(),
            consentVersion: VOICE_CONSENT_VERSION,
          });
        } catch (err) {
          unlinkQuiet(name);
          throw err;
        }
      })();

      if (!settings.notifyEmail || !deps.mailer.enabled) return;
      try {
        await deps.mailer.send(buildVoiceEmail({ name: fields.name, durationSec: fields.durationSec, adminUrl: deps.adminUrl }));
      } catch (err) {
        deps.logger?.error({ err }, "échec de l'envoi SMTP de la notification de message vocal");
      }
    },

    list: (): VoiceMessage[] => (selectAll.all() as Row[]).map(toMessage),

    unreadCount: (): number => (countUnread.get() as { n: number }).n,

    /** Fichier à servir (admin) ; 404 si la ligne ou le fichier manque. */
    audio(id: number): { path: string; mime: VoiceMime; size: number } {
      const row = find(id);
      const p = filePath(row.file);
      let size: number;
      try {
        size = fs.statSync(p).size;
      } catch {
        throw notFoundError("Fichier audio introuvable.");
      }
      return { path: p, mime: row.mime, size };
    },

    /** v1.13 : version AAC lisible partout (convertie par ffmpeg à la première demande, puis gardée). */
    async compatAudio(id: number): Promise<{ path: string; mime: VoiceMime; size: number }> {
      const row = find(id);
      if (row.mime === "audio/mp4") return this.audio(id);
      const src = filePath(row.file);
      const out = compatPath(row.file);
      if (!fs.existsSync(out)) {
        fs.mkdirSync(path.dirname(out), { recursive: true });
        const tmp = `${out}.${randomUUID()}.tmp.m4a`;
        try {
          await new Promise<void>((resolve, reject) =>
            execFile(
              "ffmpeg",
              ["-v", "error", "-y", "-i", src, "-vn", "-c:a", "aac", "-b:a", "96k", "-movflags", "+faststart", tmp],
              { timeout: 30_000 },
              (err) => (err ? reject(err) : resolve()),
            ),
          );
          fs.renameSync(tmp, out);
        } catch (err) {
          fs.rmSync(tmp, { force: true });
          deps.logger?.error({ err }, "conversion d'un message vocal en échec");
          throw new HttpError(415, "UNSUPPORTED_MEDIA_TYPE", "Conversion audio indisponible sur le serveur.");
        }
      }
      return { path: out, mime: "audio/mp4", size: fs.statSync(out).size };
    },

    update(id: number, listened: boolean): VoiceMessage {
      find(id);
      setListened.run(listened ? 1 : 0, id);
      return toMessage(find(id));
    },

    remove(id: number): void {
      const row = find(id);
      remove.run(id);
      unlinkQuiet(row.file);
    },

    /** Conservation : messages (ligne + fichier) de plus de `days` jours. */
    purgeOlderThan(days: number): number {
      const cutoff = new Date(now().getTime() - days * 24 * 3600 * 1000).toISOString();
      const rows = selectExpired.all(cutoff) as { id: number; file: string }[];
      db.transaction(() => rows.forEach((r) => remove.run(r.id)))();
      rows.forEach((r) => unlinkQuiet(r.file));
      // R-68 : fichiers orphelins de voice/ (sans ligne) supprimés. Écriture et insertion sont synchrones dans la
      // même transaction : aucun fichier « en cours » ne peut être pris pour un orphelin.
      const known = new Set((selectFiles.all() as { file: string }[]).map((r) => r.file));
      let orphans = 0;
      for (const name of fs.readdirSync(dir)) {
        if (FILE_PATTERN.test(name) && !known.has(name)) {
          unlinkQuiet(name);
          orphans += 1;
        }
      }
      return rows.length + orphans;
    },
  };
}

export type VoiceService = ReturnType<typeof createVoiceService>;

import path from "node:path";
import { isIP } from "node:net";
import dotenv from "dotenv";
import { z } from "zod";
import { isValidTimeZone } from "../utils/today.js";
import { PROJECT_ROOT, resolveFromServer } from "../utils/paths.js";

export type RateLimitRule = { windowMs: number; max: number };

export type Config = {
  nodeEnv: "development" | "production" | "test";
  port: number;
  /** Adresse d'écoute (HOST) : 0.0.0.0 par défaut (Docker), 127.0.0.1 derrière Nginx avec PM2. */
  host: string;
  corsOrigins: string[];
  databasePath: string;
  uploadDir: string;
  /** Taille max d'une image (UPLOAD_MAX_MB). */
  uploadMaxBytes: number;
  /** v1.6 : taille max d'une vidéo MP4/WebM (UPLOAD_VIDEO_MAX_MB, défaut 50 Mo). */
  uploadVideoMaxBytes: number;
  /** v1.6 : taille max d'un PDF (10 Mo, fixe ; modifiable seulement par injection de config, ex. tests). */
  uploadPdfMaxBytes: number;
  /** v1.7.1 : taille max d'un fichier audio (UPLOAD_AUDIO_MAX_MB, défaut 20 Mo). */
  uploadAudioMaxBytes: number;
  jwtSecret: string;
  jwtExpiresIn: string;
  /** Réglage `trust proxy` d'Express (TRUST_PROXY) : "loopback" par défaut, liste d'IP/CIDR/préréglages, ou nombre de sauts. */
  trustProxy: string | number;
  admin: { email: string; passwordHash?: string; password?: string };
  /** Coût bcrypt des hachages produits par le serveur (amorçage depuis ADMIN_PASSWORD, changement de mot de passe, reset-admin). */
  auth: { bcryptCost: number };
  timezone: string;
  serveClient: boolean;
  /** v1.7 : GET /api/github/profile. `username` null = route en 404. Le jeton n'est jamais renvoyé ni journalisé. */
  github: {
    username: string | null;
    token: string | null;
    cacheTtlMs: number;
    errorTtlMs: number;
    timeoutMs: number;
  };
  push: { publicKey: string | null; privateKey: string | null; subject: string };
  mail: {
    enabled: boolean;
    host: string | null;
    port: number;
    secure: boolean;
    user: string | null;
    pass: string | null;
    from: string | null;
    to: string | null;
    /** Base DB-IP City Lite (.mmdb) pour la géolocalisation approximative de l'IP dans les e-mails (facultatif). */
    geoipDbPath: string | null;
  };
  rateLimits: {
    login: RateLimitRule;
    contact: RateLimitRule;
    upload: RateLimitRule;
    global: RateLimitRule;
    /** v1.4 : PATCH /api/auth/password et /account (échecs seulement, partagé). */
    account: RateLimitRule;
    /** v1.4 : POST /api/chat/conversations, par IP. */
    chatStart: RateLimitRule;
    /** v1.4 : POST /api/chat/conversations/:id/messages, par IP. */
    chatMessage: RateLimitRule;
    /** v1.4 : lectures et présence du chat (messages, ping, inbox), par IP, hors limiteur global. */
    chatPoll: RateLimitRule;
    /** v1.8 : POST /api/terminal/history, par IP, hors limiteur global. */
    terminalHistory: RateLimitRule;
    /** v1.9 : GET /api/browser/check (en plus du global). */
    browserCheck: RateLimitRule;
    /** v1.10 : POST /api/easter-eggs/:id/hits, par IP, hors limiteur global. */
    eggHit: RateLimitRule;
    /** v1.11 : GET /api/geo/search (en plus du global). */
    geo: RateLimitRule;
    /** v1.11 : POST /api/recommendations (en plus du global). */
    recommendation: RateLimitRule;
    /** v1.12 : POST /api/voice-messages (en plus du global). */
    voice: RateLimitRule;
    /** v1.10 : POST /api/visits et /api/visits/:visitId/end (partagé), par IP, hors limiteur global. */
    visit: RateLimitRule;
    /** v1.10 : POST /api/visits/:visitId/events, par IP, hors limiteur global. */
    journey: RateLimitRule;
    /** v1.10 : POST /api/replays/:sessionId/chunks, par IP, hors limiteur global. */
    replay: RateLimitRule;
  };
};

export class ConfigError extends Error {
  readonly issues: string[];

  constructor(issues: string[]) {
    super(issues.join("\n"));
    this.name = "ConfigError";
    this.issues = issues;
  }
}

const MINUTE = 60 * 1000;

/** v1.7 (API §6 quinquies) : cache 1 h, échec mémorisé 5 min, délai amont 8 s. */
export const GITHUB_DEFAULTS = { cacheTtlMs: 60 * MINUTE, errorTtlMs: 5 * MINUTE, timeoutMs: 8_000 } as const;

/** v1.6 (API §3 bis) : limite fixe des PDF. */
export const PDF_MAX_BYTES = 10 * 1024 * 1024;

export const DEFAULT_RATE_LIMITS: Config["rateLimits"] = {
  login: { windowMs: 15 * MINUTE, max: 5 },
  contact: { windowMs: 10 * MINUTE, max: 5 },
  upload: { windowMs: 15 * MINUTE, max: 30 },
  global: { windowMs: 15 * MINUTE, max: 300 },
  account: { windowMs: 15 * MINUTE, max: 5 },
  chatStart: { windowMs: 30 * MINUTE, max: 3 },
  chatMessage: { windowMs: MINUTE, max: 20 },
  chatPoll: { windowMs: MINUTE, max: 60 },
  terminalHistory: { windowMs: 10 * MINUTE, max: 60 },
  browserCheck: { windowMs: MINUTE, max: 30 },
  eggHit: { windowMs: 10 * MINUTE, max: 30 },
  geo: { windowMs: MINUTE, max: 20 },
  recommendation: { windowMs: 24 * 60 * MINUTE, max: 3 },
  voice: { windowMs: 24 * 60 * MINUTE, max: 3 },
  visit: { windowMs: 10 * MINUTE, max: 30 },
  journey: { windowMs: 10 * MINUTE, max: 60 },
  replay: { windowMs: 30 * MINUTE, max: 150 },
};

export const DEFAULT_BCRYPT_COST = 12;
/** Coût minimal hors NODE_ENV=test. */
export const MIN_BCRYPT_COST = 10;
/** Coût minimal absolu (bcrypt), accepté uniquement si NODE_ENV=test. */
export const MIN_TEST_BCRYPT_COST = 4;

const BCRYPT_HASH = /^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/;
const JWT_DURATION = /^\d+(\.\d+)?\s*(ms|s|m|h|d|w|y)?$/i;
/** Durée de session maximale acceptée pour JWT_EXPIRES_IN. */
const JWT_MAX_MS = 30 * 24 * 60 * 60 * 1000;
const DURATION_MS: Record<string, number> = { ms: 1, s: 1000, m: 60_000, h: 3_600_000, d: 86_400_000, w: 604_800_000, y: 31_557_600_000 };

/** Durée JWT ("12h", "7d", "3600" = secondes) en millisecondes. */
function jwtDurationMs(value: string): number {
  const m = /^(\d+(?:\.\d+)?)\s*(ms|s|m|h|d|w|y)?$/i.exec(value);
  if (!m) return Number.NaN;
  return Number(m[1]) * DURATION_MS[(m[2] ?? "s").toLowerCase()]!;
}

const TRUST_PROXY_PRESETS = new Set(["loopback", "linklocal", "uniquelocal"]);
const TRUST_PROXY_MIN_V4 = 8;
const TRUST_PROXY_MIN_V6 = 16;

/** IP v4/v6 avec masque CIDR facultatif. */
function isIpOrCidr(value: string): boolean {
  const [ip, mask, ...rest] = value.split("/");
  if (rest.length > 0 || !ip) return false;
  const version = isIP(ip);
  if (version === 0) return false;
  if (mask === undefined) return true;
  if (!/^\d{1,3}$/.test(mask)) return false;
  const bits = Number(mask);
  if (bits > (version === 4 ? 32 : 128)) return false;
  // v1.9.1 (audit S-17) : plage trop large = confiance quasi totale (X-Forwarded-For forgé) → refusée.
  // IPv4 : /8 au plus large ; IPv6 : /16 ; IPv4 mappée (::ffff:a.b.c.d) : /104 (= /8 en IPv4).
  if (version === 4) return bits >= TRUST_PROXY_MIN_V4;
  if (/^::ffff:\d+\.\d+\.\d+\.\d+$/i.test(ip)) return bits >= 96 + TRUST_PROXY_MIN_V4;
  return bits >= TRUST_PROXY_MIN_V6;
}

/** TRUST_PROXY : entier 0..5 (sauts), ou liste séparée par des virgules de préréglages Express et d'IP/CIDR. */
function parseTrustProxy(value: string): string | number | null {
  if (/^\d+$/.test(value)) {
    const hops = Number(value);
    return hops <= 5 ? hops : null;
  }
  const parts = value.split(",").map((p) => p.trim()).filter(Boolean);
  if (parts.length === 0 || !parts.every((p) => TRUST_PROXY_PRESETS.has(p) || isIpOrCidr(p))) return null;
  return parts.join(",");
}

const bool = (defaultValue: boolean) =>
  z
    .enum(["true", "false", "1", "0"], { error: "booléen attendu : true, false, 1 ou 0" })
    .default(defaultValue ? "true" : "false")
    .transform((v) => v === "true" || v === "1");

const optionalString = z.string().optional();

const envSchema = z
  .object({
    NODE_ENV: z
      .enum(["development", "production", "test"], { error: "valeurs possibles : development, production, test" })
      .default("development"),
    HOST: z
      .string()
      .trim()
      .default("0.0.0.0")
      .refine((v) => isIP(v) !== 0 || v === "localhost", { error: "adresse IP attendue (ex. 0.0.0.0, 127.0.0.1, ::) ou localhost" }),
    PORT: z.coerce
      .number({ error: "nombre attendu" })
      .int({ error: "entier attendu" })
      .min(1, { error: "entre 1 et 65535" })
      .max(65535, { error: "entre 1 et 65535" })
      .default(3001),
    CORS_ORIGIN: z.string({ error: "requise" }),
    DATABASE_PATH: z.string().default("./data/portfolio.db"),
    UPLOAD_DIR: z.string().default("./uploads"),
    UPLOAD_MAX_MB: z.coerce
      .number({ error: "nombre attendu" })
      .positive({ error: "nombre strictement positif attendu" })
      .max(100, { error: "100 Mo maximum" })
      .default(5),
    UPLOAD_VIDEO_MAX_MB: z.coerce
      .number({ error: "nombre attendu" })
      .positive({ error: "nombre strictement positif attendu" })
      .max(1024, { error: "1024 Mo maximum" })
      .default(50),
    UPLOAD_AUDIO_MAX_MB: z.coerce
      .number({ error: "nombre attendu" })
      .positive({ error: "nombre strictement positif attendu" })
      .max(1024, { error: "1024 Mo maximum" })
      .default(20),
    JWT_SECRET: z.string({ error: "requise" }).min(32, { error: "au moins 32 caractères" }),
    JWT_EXPIRES_IN: z
      .string()
      .regex(JWT_DURATION, { error: "durée invalide (ex. 30m, 12h, 7d)" })
      .refine((v) => jwtDurationMs(v) <= JWT_MAX_MS, { error: "30 jours maximum" })
      .default("12h"),
    ADMIN_EMAIL: z.string({ error: "requise" }).pipe(z.email({ error: "e-mail invalide" })),
    ADMIN_PASSWORD_HASH: z.string().regex(BCRYPT_HASH, { error: "hash bcrypt invalide" }).optional(),
    ADMIN_PASSWORD: optionalString.refine((v) => v === undefined || Buffer.byteLength(v, "utf8") <= 72, {
      error: "72 octets maximum (limite de bcrypt)",
    }),
    TRUST_PROXY: z
      .string()
      .refine((v) => parseTrustProxy(v) !== null, {
        error:
          "loopback, linklocal, uniquelocal, IP ou CIDR (séparés par des virgules ; masque /8 minimum en IPv4, /16 en IPv6), ou nombre de sauts (0 à 5)",
      })
      .default("loopback"),
    BCRYPT_COST: z.coerce
      .number({ error: "nombre attendu" })
      .int({ error: "entier attendu" })
      .min(MIN_TEST_BCRYPT_COST, { error: `entre ${MIN_TEST_BCRYPT_COST} et 15` })
      .max(15, { error: `entre ${MIN_TEST_BCRYPT_COST} et 15` })
      .default(DEFAULT_BCRYPT_COST),
    APP_TIMEZONE: z
      .string()
      .refine(isValidTimeZone, { error: "fuseau horaire IANA inconnu (ex. Europe/Paris)" })
      .default("Europe/Paris"),
    SERVE_CLIENT: bool(false),
    MAIL_ENABLED: bool(true),
    SMTP_HOST: optionalString,
    SMTP_PORT: z.coerce
      .number({ error: "nombre attendu" })
      .int({ error: "entier attendu" })
      .min(1, { error: "entre 1 et 65535" })
      .max(65535, { error: "entre 1 et 65535" })
      .default(587),
    SMTP_SECURE: bool(false),
    SMTP_USER: optionalString,
    SMTP_PASS: optionalString,
    MAIL_FROM: optionalString,
    MAIL_TO: z.string().pipe(z.email({ error: "e-mail invalide" })).optional(),
    GEOIP_DB_PATH: optionalString,
    // v1.13 : notifications push (Web Push). Sans les deux clés : désactivées.
    VAPID_PUBLIC_KEY: optionalString,
    VAPID_PRIVATE_KEY: optionalString,
    VAPID_SUBJECT: optionalString,
    GITHUB_USERNAME: z
      .string()
      .regex(/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/, { error: "nom d'utilisateur GitHub invalide" })
      .optional(),
    GITHUB_TOKEN: optionalString,
  });

type Issue = { name: string; message: string };

/** Règles entre variables : évaluées sur l'env brut, pour être listées même si d'autres variables sont invalides. */
function crossChecks(env: Record<string, string>): Issue[] {
  const issues: Issue[] = [];
  const isProd = env.NODE_ENV === "production";
  if (!env.ADMIN_PASSWORD_HASH && !env.ADMIN_PASSWORD) {
    issues.push({
      name: "ADMIN_PASSWORD_HASH",
      message: isProd ? "requise en production" : "définir ADMIN_PASSWORD_HASH (ou ADMIN_PASSWORD en développement)",
    });
  } else if (isProd && !env.ADMIN_PASSWORD_HASH) {
    issues.push({ name: "ADMIN_PASSWORD_HASH", message: "requise en production" });
  }
  // Secret JWT de production : refuse les valeurs triviales (« xxxx… », « 1234… »).
  if (isProd && env.JWT_SECRET && new Set(env.JWT_SECRET).size < 12) {
    issues.push({ name: "JWT_SECRET", message: "trop peu varié en production (ex. openssl rand -base64 48)" });
  }
  if (isProd && env.ADMIN_PASSWORD) {
    issues.push({ name: "ADMIN_PASSWORD", message: "interdit en production, utiliser ADMIN_PASSWORD_HASH" });
  }
  if (env.BCRYPT_COST !== undefined && env.NODE_ENV !== "test") {
    const cost = Number(env.BCRYPT_COST);
    if (Number.isInteger(cost) && cost >= MIN_TEST_BCRYPT_COST && cost < MIN_BCRYPT_COST) {
      issues.push({
        name: "BCRYPT_COST",
        message: `au moins ${MIN_BCRYPT_COST} (${MIN_TEST_BCRYPT_COST} accepté seulement si NODE_ENV=test)`,
      });
    }
  }
  if (env.CORS_ORIGIN !== undefined) {
    const origins = splitOrigins(env.CORS_ORIGIN);
    if (origins.length === 0) issues.push({ name: "CORS_ORIGIN", message: "au moins une origine" });
    for (const origin of origins) {
      if (!isOrigin(origin)) {
        issues.push({
          name: "CORS_ORIGIN",
          message: `origine invalide « ${origin} » (ex. https://ressane.fr, sans slash final)`,
        });
      }
    }
  }
  const mailEnabled = env.MAIL_ENABLED !== "false" && env.MAIL_ENABLED !== "0";
  if (mailEnabled && env.SMTP_HOST && env.MAIL_TO && !env.MAIL_FROM) {
    issues.push({ name: "MAIL_FROM", message: "requise quand l'envoi SMTP est activé" });
  }
  return issues;
}

function splitOrigins(value: string): string[] {
  return value
    .split(",")
    .map((o) => o.trim())
    .filter(Boolean);
}

function isOrigin(value: string): boolean {
  try {
    const url = new URL(value);
    return (url.protocol === "http:" || url.protocol === "https:") && url.origin === value;
  } catch {
    return false;
  }
}

/** Variables vides ("" ou espaces) traitées comme absentes. */
function normalizeEnv(env: Record<string, string | undefined>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(env)) {
    if (value === undefined) continue;
    const trimmed = value.trim();
    if (trimmed !== "") out[key] = trimmed;
  }
  return out;
}

/**
 * Valide l'environnement et construit la configuration.
 * Lève `ConfigError` (avec la liste complète des problèmes) au lieu de quitter le process.
 */
export function loadConfig(env: Record<string, string | undefined>): Config {
  const raw = normalizeEnv(env);
  const result = envSchema.safeParse(raw);
  const issues: Issue[] = [
    ...(result.success
      ? []
      : result.error.issues.map((issue) => ({
          name: issue.path.map(String).join(".") || "(environnement)",
          message: issue.message,
        }))),
    ...crossChecks(raw),
  ];
  if (!result.success || issues.length > 0) {
    throw new ConfigError(
      issues.map((i) => `Variable d'environnement manquante ou invalide : ${i.name} (${i.message})`),
    );
  }
  const e = result.data;

  const mailTo = e.MAIL_TO ?? null;
  const smtpHost = e.SMTP_HOST ?? null;

  return {
    nodeEnv: e.NODE_ENV,
    port: e.PORT,
    host: e.HOST,
    corsOrigins: splitOrigins(e.CORS_ORIGIN),
    databasePath: resolveFromServer(e.DATABASE_PATH),
    uploadDir: resolveFromServer(e.UPLOAD_DIR),
    uploadMaxBytes: Math.round(e.UPLOAD_MAX_MB * 1024 * 1024),
    uploadVideoMaxBytes: Math.round(e.UPLOAD_VIDEO_MAX_MB * 1024 * 1024),
    uploadPdfMaxBytes: PDF_MAX_BYTES,
    uploadAudioMaxBytes: Math.round(e.UPLOAD_AUDIO_MAX_MB * 1024 * 1024),
    jwtSecret: e.JWT_SECRET,
    jwtExpiresIn: e.JWT_EXPIRES_IN,
    trustProxy: parseTrustProxy(e.TRUST_PROXY) ?? "loopback",
    admin: {
      email: e.ADMIN_EMAIL.toLowerCase(),
      ...(e.ADMIN_PASSWORD_HASH ? { passwordHash: e.ADMIN_PASSWORD_HASH } : { password: e.ADMIN_PASSWORD }),
    },
    auth: { bcryptCost: e.BCRYPT_COST },
    timezone: e.APP_TIMEZONE,
    serveClient: e.SERVE_CLIENT,
    github: {
      username: e.GITHUB_USERNAME ?? null,
      token: e.GITHUB_TOKEN ?? null,
      ...GITHUB_DEFAULTS,
    },
    push: {
      publicKey: e.VAPID_PUBLIC_KEY ?? null,
      privateKey: e.VAPID_PRIVATE_KEY ?? null,
      subject: e.VAPID_SUBJECT ?? (mailTo ? `mailto:${mailTo}` : "mailto:admin@example.com"),
    },
    mail: {
      enabled: e.MAIL_ENABLED && smtpHost !== null && mailTo !== null,
      host: smtpHost,
      port: e.SMTP_PORT,
      secure: e.SMTP_SECURE,
      user: e.SMTP_USER ?? null,
      pass: e.SMTP_PASS ?? null,
      from: e.MAIL_FROM ?? null,
      to: mailTo,
      geoipDbPath: e.GEOIP_DB_PATH ?? null,
    },
    rateLimits: structuredClone(DEFAULT_RATE_LIMITS),
  };
}

/**
 * Charge `.env` (racine du monorepo) puis valide `process.env`.
 * Point d'entrée unique pour les scripts CLI (seed, etc.) : seul ce module lit `process.env`.
 */
export function loadConfigFromProcessEnv(): Config {
  dotenv.config({ path: path.join(PROJECT_ROOT, ".env"), quiet: true });
  return loadConfig(process.env);
}

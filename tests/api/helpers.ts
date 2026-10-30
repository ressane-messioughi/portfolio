import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import request from "supertest";
import { expect } from "vitest";
import { createApp } from "../../server/src/app.js";
import { loadConfig } from "../../server/src/config/env.js";
import { openDb } from "../../server/src/db/connection.js";
import { migrate } from "../../server/src/db/migrate.js";
import { ADMIN_EMAIL, ADMIN_PASSWORD, baseEnv } from "./env.js";

export { ADMIN_EMAIL, ADMIN_PASSWORD, ALLOWED_ORIGIN, JWT_SECRET, baseEnv } from "./env.js";

export type SentMail = Record<string, unknown>;

export type FakeMailer = {
  enabled: boolean;
  sent: SentMail[];
  fail: boolean;
  send: (msg: SentMail) => Promise<void>;
};

export function fakeMailer(enabled = true): FakeMailer {
  const mailer: FakeMailer = {
    enabled,
    sent: [],
    fail: false,
    async send(msg: SentMail) {
      if (mailer.fail) throw new Error("SMTP simulé en échec");
      mailer.sent.push(msg);
    },
  };
  return mailer;
}

type RateLimit = { windowMs: number; max: number };

export type BuildOptions = {
  env?: Record<string, string | undefined>;
  mailer?: FakeMailer | null;
  /** Clés v1.4 (account, chat*) : noms à confirmer avec le backend ; toute clé inconnue de la config est ignorée par le serveur. */
  rateLimits?: Partial<Record<string, RateLimit>>;
  uploadMaxBytes?: number;
  /** Horloge injectable (createApp({ now })) : chat, présence, notifications. */
  now?: () => Date;
  /** (v1.7) createApp({ githubFetch }) : appels api.github.com mockés, jamais d'appel réel. */
  githubFetch?: typeof fetch;
  /** (v1.9) createApp({ browserNet }) : DNS + requête épinglée mockés (GET /api/browser/check), jamais de réseau réel. */
  browserNet?: BrowserNet;
  /** (v1.11) createApp({ geoFetch }) : proxy Nominatim mocké (GET /api/geo/search), jamais de réseau réel. */
  geoFetch?: typeof fetch;
  /** (v1.12) createApp({ voiceDir }) : dossier privé des messages vocaux (hors /uploads). */
  voiceDir?: string;
  /** (v1.9) createApp({ logger }) : journal capturé (audit S-01/S-02 : ni jeton, ni UA, IP tronquée). */
  logger?: unknown;
};

export type BrowserNetRequest = { ip: string; host: string; path: string; method: "HEAD" | "GET"; timeoutMs: number; maxBytes: number };
export type BrowserNetResponse = { status: number; headers: Record<string, string>; body: string };
export type BrowserNet = { lookup(host: string): Promise<string[]>; request(opts: BrowserNetRequest): Promise<BrowserNetResponse> };

const LOOSE: RateLimit = { windowMs: 60_000, max: 10_000 };

export function buildApp(options: BuildOptions = {}) {
  const uploadDir = mkdtempSync(path.join(tmpdir(), "portfolio-uploads-"));
  const config = loadConfig(baseEnv({ UPLOAD_DIR: uploadDir, ...options.env }));
  config.uploadDir = uploadDir;
  if (options.uploadMaxBytes !== undefined) config.uploadMaxBytes = options.uploadMaxBytes;
  // Toutes les limites présentes (y compris celles ajoutées plus tard) sont relâchées, puis surchargées au besoin.
  const loose = Object.fromEntries(
    Object.keys({ login: 1, contact: 1, upload: 1, global: 1, ...config.rateLimits }).map((k) => [k, LOOSE]),
  );
  config.rateLimits = { ...loose, ...options.rateLimits } as typeof config.rateLimits;
  const db = openDb(":memory:");
  migrate(db);
  const mailer = options.mailer === undefined ? fakeMailer(false) : options.mailer;
  const app = createApp({ config, db, ...(mailer ? { mailer } : {}), ...(options.now ? { now: options.now } : {}), ...(options.githubFetch ? { githubFetch: options.githubFetch } : {}), ...(options.browserNet ? { browserNet: options.browserNet } : {}), ...(options.geoFetch ? { geoFetch: options.geoFetch } : {}), ...(options.voiceDir ? { voiceDir: options.voiceDir } : {}), ...(options.logger ? { logger: options.logger as never } : {}) });
  return {
    app,
    db,
    config,
    mailer,
    uploadDir,
    cleanup() {
      db.close();
      rmSync(uploadDir, { recursive: true, force: true });
    },
  };
}

export async function login(app: Parameters<typeof request>[0]): Promise<string> {
  const res = await request(app).post("/api/auth/login").send({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD });
  expect(res.status).toBe(200);
  return res.body.token as string;
}

export function bearer(token: string): { Authorization: string } {
  return { Authorization: `Bearer ${token}` };
}

/** Vérifie la forme ApiError du contrat (§0). */
export function expectApiError(res: request.Response, status: number, code: string): void {
  expect(res.status, JSON.stringify(res.body)).toBe(status);
  expect(res.headers["content-type"]).toMatch(/application\/json/);
  expect(res.body).toHaveProperty("error");
  expect(res.body.error.code).toBe(code);
  expect(typeof res.body.error.message).toBe("string");
  expect(res.body.error.message.length).toBeGreaterThan(0);
  expect(JSON.stringify(res.body)).not.toMatch(/\bat .+\.(ts|js):\d+/); // pas de stack trace
  if (code === "VALIDATION_ERROR") {
    expect(Array.isArray(res.body.error.details)).toBe(true);
    for (const d of res.body.error.details) {
      expect(typeof d.path).toBe("string");
      expect(typeof d.message).toBe("string");
    }
  }
}

export function detailPaths(res: request.Response): string[] {
  return (res.body.error?.details ?? []).map((d: { path: string }) => d.path);
}

export const ISO_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/;

/** "Aujourd'hui" en Europe/Paris, décalé de `offsetDays`, au format YYYY-MM-DD. */
export function parisDay(offsetDays = 0): string {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date());
  const d = new Date(`${today}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + offsetDays);
  return d.toISOString().slice(0, 10);
}

/** PNG 1x1 valide. */
export const PNG_1PX = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

export const SVG_XSS = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');

import { randomBytes } from "node:crypto";
import { gzipSync } from "node:zlib";
import request from "supertest";
import { bearer, buildApp, login } from "./helpers.js";

/** Outils communs aux tests v1.10 (visites, parcours, replay, sessions, RGPD) : horloge simulée via createApp({ now }). */

export const CHROME = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36";
export const FIREFOX = "Mozilla/5.0 (Macintosh; Intel Mac OS X 14.0; rv:131.0) Gecko/20100101 Firefox/131.0";
export const DAY_MS = 24 * 3600_000;
export const MIN_MS = 60_000;

export type Ctx = ReturnType<typeof buildApp> & {
  auth: { Authorization: string };
  clock: { now: Date };
  advance(ms: number): void;
  day(d?: Date): string;
};

/** Démarre à 11 h heure de Paris (aucun passage de minuit accidentel). */
export async function setupV110(opts: Parameters<typeof buildApp>[0] = {}): Promise<Ctx> {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date());
  const clock = { now: new Date(`${today}T10:00:00Z`) };
  const base = buildApp({ now: () => clock.now, ...opts });
  const auth = bearer(await login(base.app));
  return Object.assign(base, {
    auth,
    clock,
    advance: (ms: number) => void (clock.now = new Date(clock.now.getTime() + ms)),
    day: (d: Date = clock.now) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(d),
  });
}

export async function newVisit(ctx: Ctx, extra: Record<string, unknown> = {}, ua = CHROME): Promise<string> {
  const r = await request(ctx.app).post("/api/visits").set("User-Agent", ua).send({ path: "/", referrer: null, layout: "desktop", lang: "fr", ...extra });
  if (r.status !== 201) throw new Error(`POST /api/visits → ${r.status} ${r.text}`);
  return r.body.visitId as string;
}

export const postEvents = (ctx: Ctx, id: string, events: unknown, headers: Record<string, string> = {}) =>
  request(ctx.app).post(`/api/visits/${id}/events`).set({ "User-Agent": CHROME, ...headers }).send({ events } as object);

export type RrEvent = { type: number; timestamp: number; data: Record<string, unknown> };
export const rr = (n = 3, t0 = 1_700_000_000_000): RrEvent[] => Array.from({ length: n }, (_, i) => ({ type: i === 0 ? 4 : 3, timestamp: t0 + i * 50, data: { i } }));
export const gz = (v: unknown) => gzipSync(Buffer.from(typeof v === "string" ? v : JSON.stringify(v)));
/** Chunk peu compressible d'environ `kb` Ko compressés (données aléatoires en base64). */
export const bigChunk = (kb: number, t0 = 1_700_000_000_000) =>
  gz([{ type: 3, timestamp: t0, data: { blob: randomBytes(kb * 1024).toString("base64") } }]);

export const postChunk = (ctx: Ctx, id: string, seq: unknown, body: Buffer, headers: Record<string, string> = {}) => {
  const q = seq === undefined ? "" : `?seq=${encodeURIComponent(String(seq))}`;
  return request(ctx.app).post(`/api/replays/${id}/chunks${q}`).set({ "User-Agent": CHROME, "Content-Type": "application/octet-stream", ...headers }).send(body);
};

export const session = async (ctx: Ctx, id: string) => request(ctx.app).get(`/api/sessions/${id}`).set(ctx.auth);
export const replay = async (ctx: Ctx, id: string) => request(ctx.app).get(`/api/replays/${id}`).set(ctx.auth);

/** Redémarrage simulé : nouvelle app sur la même base et la même horloge (purges au démarrage). */
export async function restart(ctx: Ctx) {
  const { createApp } = await import("../../server/src/app.js");
  ctx.app = createApp({ config: ctx.config, db: ctx.db, now: () => ctx.clock.now } as never) as never;
  ctx.auth = bearer(await login(ctx.app));
}

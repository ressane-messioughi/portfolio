import webpush from "web-push";
import type { Db } from "../db/connection.js";
import type { SubscribeInput } from "../schemas/push.js";
import type { Mailer, MailMessage } from "./mailer.js";

export type PushConfig = { publicKey: string | null; privateKey: string | null; subject: string };
export type PushPayload = { title: string; body: string; url: string; event?: string };

/** Types d'événements notifiables (un interrupteur chacun dans Admin › Notifications). « like » : à venir. */
export const PUSH_EVENTS = ["contact", "chat", "voice", "recommendation", "booking", "visit", "cv", "like"] as const;
export type PushEvent = (typeof PUSH_EVENTS)[number];
export type PushDevice = { id: number; label: string; endpointHost: string; createdAt: string; lastUsedAt: string | null };

type Row = {
  id: number;
  endpoint: string;
  p256dh: string;
  auth: string;
  label: string;
  created_at: string;
  last_used_at: string | null;
  failures: number;
};

const MAX_DEVICES = 20;
const host = (endpoint: string) => {
  try {
    return new URL(endpoint).hostname;
  } catch {
    return "";
  }
};

/** v1.13 : notifications push de l'admin (Web Push, clés VAPID dans l'environnement). Sans clés : désactivé. */
export function createPushService(
  db: Db,
  config: PushConfig,
  deps: { logger?: { warn: (o: object, m: string) => void; error: (o: object, m: string) => void }; now?: () => Date } = {},
) {
  const enabled = Boolean(config.publicKey && config.privateKey);
  const now = deps.now ?? (() => new Date());
  if (enabled) webpush.setVapidDetails(config.subject, config.publicKey!, config.privateKey!);

  const all = db.prepare("SELECT * FROM push_subscriptions ORDER BY created_at DESC, id DESC");
  const toDevice = (r: Row): PushDevice => ({
    id: r.id,
    label: r.label,
    endpointHost: host(r.endpoint),
    createdAt: r.created_at,
    lastUsedAt: r.last_used_at,
  });

  async function sendTo(rows: Row[], payload: PushPayload): Promise<{ sent: number; failed: number }> {
    if (!enabled) return { sent: 0, failed: 0 };
    const body = JSON.stringify({ ...payload, icon: "/icons/apple-touch-icon.png", tag: payload.url });
    let sent = 0;
    let failed = 0;
    await Promise.all(
      rows.map(async (r) => {
        try {
          await webpush.sendNotification({ endpoint: r.endpoint, keys: { p256dh: r.p256dh, auth: r.auth } }, body, {
            TTL: 24 * 3600,
            timeout: 8000,
          });
          sent += 1;
          db.prepare("UPDATE push_subscriptions SET last_used_at = ?, failures = 0 WHERE id = ?").run(now().toISOString(), r.id);
        } catch (err) {
          failed += 1;
          const status = (err as { statusCode?: number }).statusCode;
          // 404 / 410 : abonnement expiré ou révoqué → supprimé ; sinon, supprimé après 5 échecs.
          if (status === 404 || status === 410) db.prepare("DELETE FROM push_subscriptions WHERE id = ?").run(r.id);
          else {
            db.prepare("UPDATE push_subscriptions SET failures = failures + 1 WHERE id = ?").run(r.id);
            db.prepare("DELETE FROM push_subscriptions WHERE id = ? AND failures >= 5").run(r.id);
            deps.logger?.warn({ status, host: host(r.endpoint) }, "échec d'envoi d'une notification push");
          }
        }
      }),
    );
    return { sent, failed };
  }

  return {
    enabled,
    publicKey: config.publicKey,

    list: (): PushDevice[] => (all.all() as Row[]).map(toDevice),

    subscribe(input: SubscribeInput): PushDevice {
      const at = now().toISOString();
      db.prepare(
        `INSERT INTO push_subscriptions (endpoint, p256dh, auth, label, created_at) VALUES (@endpoint, @p256dh, @auth, @label, @at)
         ON CONFLICT(endpoint) DO UPDATE SET p256dh = excluded.p256dh, auth = excluded.auth, label = excluded.label, failures = 0`,
      ).run({ endpoint: input.endpoint, p256dh: input.keys.p256dh, auth: input.keys.auth, label: input.label, at });
      // Au-delà de 20 appareils, les plus anciens sont retirés.
      db.prepare(
        `DELETE FROM push_subscriptions WHERE id NOT IN (SELECT id FROM push_subscriptions ORDER BY created_at DESC, id DESC LIMIT ${MAX_DEVICES})`,
      ).run();
      return toDevice(db.prepare("SELECT * FROM push_subscriptions WHERE endpoint = ?").get(input.endpoint) as Row);
    },

    unsubscribe: (endpoint: string): boolean =>
      db.prepare("DELETE FROM push_subscriptions WHERE endpoint = ?").run(endpoint).changes > 0,

    remove: (id: number): boolean => db.prepare("DELETE FROM push_subscriptions WHERE id = ?").run(id).changes > 0,

    /** Préférences : tout est activé par défaut. */
    prefs(): Record<PushEvent, boolean> {
      const rows = db.prepare("SELECT event, enabled FROM push_prefs").all() as { event: string; enabled: number }[];
      const off = new Set(rows.filter((r) => !r.enabled).map((r) => r.event));
      return Object.fromEntries(PUSH_EVENTS.map((e) => [e, !off.has(e)])) as Record<PushEvent, boolean>;
    },

    setPrefs(patch: Partial<Record<PushEvent, boolean>>): Record<PushEvent, boolean> {
      const upsert = db.prepare(
        "INSERT INTO push_prefs (event, enabled) VALUES (?, ?) ON CONFLICT(event) DO UPDATE SET enabled = excluded.enabled",
      );
      db.transaction(() => {
        for (const [event, on] of Object.entries(patch)) upsert.run(event, on ? 1 : 0);
      })();
      return this.prefs();
    },

    /** Envoi à tous les appareils, si ce type d'événement est activé ; ne lève jamais (best-effort). */
    async notify(payload: PushPayload): Promise<{ sent: number; failed: number }> {
      try {
        if (payload.event) {
          const row = db.prepare("SELECT enabled FROM push_prefs WHERE event = ?").get(payload.event) as
            | { enabled: number }
            | undefined;
          if (row && !row.enabled) return { sent: 0, failed: 0 };
        }
        return await sendTo(all.all() as Row[], payload);
      } catch (err) {
        deps.logger?.error({ err }, "échec des notifications push");
        return { sent: 0, failed: 0 };
      }
    },
  };
}

export type PushService = ReturnType<typeof createPushService>;

/**
 * Les notifications de l'admin (contact, chat, recommandation, vocal) passent par le mailer : chaque message qui
 * porte un `push` part aussi sur les appareils abonnés, même si l'e-mail est désactivé.
 */
export function withPush(mailer: Mailer, push: PushService): Mailer {
  if (!push.enabled) return mailer;
  return {
    enabled: mailer.enabled || push.enabled,
    async send(message: MailMessage) {
      if (message.push) void push.notify(message.push);
      if (mailer.enabled) await mailer.send(message);
    },
  };
}

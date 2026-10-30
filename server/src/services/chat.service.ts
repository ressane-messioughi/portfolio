import { createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import type { Db } from "../db/connection.js";
import type { InboxQuery, StartConversationInput, UpdateConversationBody } from "../schemas/chat.js";
import { HttpError, notFoundError } from "../utils/HttpError.js";
import type { Logger } from "../utils/logger.js";
import { buildChatEmail, type Mailer } from "./mailer.js";
import { paginate, type Paginated } from "./pagination.js";

export type ChatSender = "visitor" | "admin";
export type ChatConversationStatus = "open" | "closed";

export type ChatMessage = {
  id: number;
  conversationId: string;
  sender: ChatSender;
  text: string;
  createdAt: string;
};

export type ChatConversationPublic = { id: string; status: ChatConversationStatus; createdAt: string };

export type ChatConversationSummary = {
  id: string;
  name: string | null;
  email: string | null;
  status: ChatConversationStatus;
  createdAt: string;
  lastMessageAt: string;
  lastMessagePreview: string | null;
  lastMessageSender: ChatSender | null;
  unreadCount: number;
  visitorLastSeenAt: string | null;
  visitorOnline: boolean;
};

export const MESSAGES_PER_CALL = 100;
export const ONLINE_WINDOW_MS = 30_000;
/** Au plus une notification e-mail par conversation sur cette fenêtre (API v1.4.1 §6 ter). */
export const NOTIFY_INTERVAL_MS = 15 * 60_000;
const PREVIEW_LENGTH = 120;
export const CONVERSATION_CLOSED_MESSAGE = "Cette discussion est terminée.";
const CONVERSATION_NOT_FOUND = "Discussion introuvable.";

type ConversationRow = {
  id: string;
  name: string | null;
  email: string | null;
  status: ChatConversationStatus;
  visitor_token_hash: string;
  admin_last_read_id: number;
  visitor_last_seen_at: string | null;
  last_message_at: string;
  notified_at: string | null;
  created_at: string;
};

type SummaryRow = ConversationRow & {
  unread_count: number;
  last_text: string | null;
  last_sender: ChatSender | null;
};

type MessageRow = { id: number; conversation_id: string; sender: ChatSender; text: string; created_at: string };

const toMessage = (row: MessageRow): ChatMessage => ({
  id: row.id,
  conversationId: row.conversation_id,
  sender: row.sender,
  text: row.text,
  createdAt: row.created_at,
});

const preview = (text: string | null): string | null =>
  text === null ? null : Array.from(text).slice(0, PREVIEW_LENGTH).join("");

const toSummary = (row: SummaryRow, now: number): ChatConversationSummary => ({
  id: row.id,
  name: row.name,
  email: row.email,
  status: row.status,
  createdAt: row.created_at,
  lastMessageAt: row.last_message_at,
  lastMessagePreview: preview(row.last_text),
  lastMessageSender: row.last_sender,
  unreadCount: row.unread_count,
  visitorLastSeenAt: row.visitor_last_seen_at,
  visitorOnline: row.visitor_last_seen_at !== null && now - Date.parse(row.visitor_last_seen_at) < ONLINE_WINDOW_MS,
});

const hashToken = (token: string): Buffer => createHash("sha256").update(token, "utf8").digest();

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
/** `:id` de conversation : UUID v4, sinon 404 (exception à la règle des `:id` entiers, API §6 ter). */
export const isConversationId = (value: unknown): value is string => typeof value === "string" && UUID_V4.test(value);

const SUMMARY_SELECT = `
  SELECT c.*,
    (SELECT COUNT(*) FROM chat_messages m
      WHERE m.conversation_id = c.id AND m.sender = 'visitor' AND m.id > c.admin_last_read_id) AS unread_count,
    lm.text AS last_text,
    lm.sender AS last_sender
  FROM chat_conversations c
  LEFT JOIN chat_messages lm
    ON lm.id = (SELECT MAX(id) FROM chat_messages WHERE conversation_id = c.id)`;

export function createChatService(
  db: Db,
  mailer: Mailer,
  options: { timezone: string; logger?: Logger; /** Horloge injectable (tests) ; défaut : heure système. */ now?: () => Date },
) {
  const { timezone, logger } = options;
  const clock = options.now ?? (() => new Date());
  const nowIso = (): string => clock().toISOString();

  const selectConversation = db.prepare("SELECT * FROM chat_conversations WHERE id = ?");
  const selectSummary = db.prepare(`${SUMMARY_SELECT} WHERE c.id = ?`);
  const selectMessagesAfter = db.prepare(
    "SELECT * FROM chat_messages WHERE conversation_id = ? AND id > ? ORDER BY id ASC LIMIT ?",
  );
  const insertMessage = db.prepare(
    "INSERT INTO chat_messages (conversation_id, sender, text, created_at) VALUES (?, ?, ?, ?)",
  );
  const selectMessage = db.prepare("SELECT * FROM chat_messages WHERE id = ?");
  const touchLastMessage = db.prepare("UPDATE chat_conversations SET last_message_at = ? WHERE id = ?");
  const markAllRead = db.prepare(
    `UPDATE chat_conversations
       SET admin_last_read_id = COALESCE((SELECT MAX(id) FROM chat_messages WHERE conversation_id = ?), 0)
     WHERE id = ?`,
  );
  // Réserve atomiquement le créneau de notification (au plus 1 / 15 min / conversation).
  const claimNotification = db.prepare(
    `UPDATE chat_conversations SET notified_at = @now
     WHERE id = @id AND (notified_at IS NULL OR notified_at <= @threshold)`,
  );
  const releaseNotification = db.prepare(
    "UPDATE chat_conversations SET notified_at = @previous WHERE id = @id AND notified_at = @now",
  );

  const findConversation = (id: string): ConversationRow | undefined =>
    isConversationId(id) ? (selectConversation.get(id) as ConversationRow | undefined) : undefined;

  const getConversation = (id: string): ConversationRow => {
    const row = findConversation(id);
    if (!row) throw notFoundError(CONVERSATION_NOT_FOUND);
    return row;
  };

  const getSummary = (id: string): ChatConversationSummary => {
    const row = isConversationId(id) ? (selectSummary.get(id) as SummaryRow | undefined) : undefined;
    if (!row) throw notFoundError(CONVERSATION_NOT_FOUND);
    return toSummary(row, clock().getTime());
  };

  const listMessages = (conversationId: string, after: number): ChatMessage[] =>
    (selectMessagesAfter.all(conversationId, after, MESSAGES_PER_CALL) as MessageRow[]).map(toMessage);

  /** Ajoute un message et met à jour `last_message_at` (transaction). */
  const addMessage = db.transaction((conversationId: string, sender: ChatSender, text: string): ChatMessage => {
    const now = nowIso();
    const result = insertMessage.run(conversationId, sender, text, now);
    touchLastMessage.run(now, conversationId);
    return toMessage(selectMessage.get(Number(result.lastInsertRowid)) as MessageRow);
  });

  const assertOpen = (row: ConversationRow): void => {
    if (row.status === "closed") throw new HttpError(409, "CONVERSATION_CLOSED", CONVERSATION_CLOSED_MESSAGE);
  };

  /** Notification à MAIL_TO, au plus 1 / 15 min / conversation ; un échec SMTP est journalisé, jamais renvoyé. */
  async function notify(row: ConversationRow, kind: "start" | "message", message: string | null): Promise<void> {
    if (!mailer.enabled) return;
    const nowMs = clock().getTime();
    const now = new Date(nowMs).toISOString();
    const threshold = new Date(nowMs - NOTIFY_INTERVAL_MS).toISOString();
    const previous = (selectConversation.get(row.id) as ConversationRow | undefined)?.notified_at ?? null;
    if (claimNotification.run({ id: row.id, now, threshold }).changes === 0) return;
    try {
      await mailer.send(
        buildChatEmail({ kind, name: row.name, email: row.email, message, createdAt: now, timezone }),
      );
    } catch (err) {
      // Échec : on libère le créneau pour que le prochain message retente l'envoi.
      releaseNotification.run({ id: row.id, now, previous });
      logger?.error({ err, conversationId: row.id }, "échec de l'envoi SMTP de la notification de chat");
    }
  }

  return {
    /**
     * Crée une conversation (et son premier message éventuel), puis notifie l'admin par e-mail.
     * Pot de miel rempli → réponse factice, rien n'est stocké ni envoyé.
     */
    async start(input: StartConversationInput): Promise<{
      conversation: ChatConversationPublic;
      visitorToken: string;
      messages: ChatMessage[];
    }> {
      const visitorToken = randomBytes(32).toString("base64url");
      if (input.website && input.website.trim() !== "") {
        logger?.warn("conversation de chat ignorée (pot de miel rempli)");
        return {
          conversation: { id: randomUUID(), status: "open", createdAt: nowIso() },
          visitorToken,
          messages: [],
        };
      }

      const id = randomUUID();
      const now = nowIso();
      const message = input.message ?? null;
      const { row, messages } = db.transaction(() => {
        db.prepare(
          `INSERT INTO chat_conversations (id, name, email, status, visitor_token_hash, last_message_at, created_at)
           VALUES (?, ?, ?, 'open', ?, ?, ?)`,
        ).run(id, input.name ?? null, input.email ?? null, hashToken(visitorToken).toString("hex"), now, now);
        const created = message === null ? [] : [addMessage(id, "visitor", message)];
        return { row: getConversation(id), messages: created };
      })();

      await notify(row, "start", message);
      return {
        conversation: { id: row.id, status: row.status, createdAt: row.created_at },
        visitorToken,
        messages,
      };
    },

    /** Vrai si `token` est le jeton visiteur de la conversation (comparaison en temps constant). */
    verifyVisitorToken(id: string, token: string | undefined): boolean {
      const row = findConversation(id);
      const provided = hashToken(token ?? "");
      const expected = row ? Buffer.from(row.visitor_token_hash, "hex") : hashToken(randomBytes(32).toString("hex"));
      const match = expected.length === provided.length && timingSafeEqual(expected, provided);
      return row !== undefined && token !== undefined && token !== "" && match;
    },

    /** Polling visiteur : messages d'id > after (ne compte pas comme présence, voir `ping`). */
    visitorMessages(id: string, after: number): { status: ChatConversationStatus; messages: ChatMessage[] } {
      const row = getConversation(id);
      return { status: row.status, messages: listMessages(id, after) };
    },

    /** Présence : met à jour `visitorLastSeenAt`. */
    ping(id: string): void {
      const result = db
        .prepare("UPDATE chat_conversations SET visitor_last_seen_at = ? WHERE id = ?")
        .run(nowIso(), id);
      if (result.changes === 0) throw notFoundError(CONVERSATION_NOT_FOUND);
    },

    async visitorSend(id: string, text: string): Promise<ChatMessage> {
      const row = getConversation(id);
      assertOpen(row);
      const message = addMessage(id, "visitor", text);
      await notify(row, "message", text);
      return message;
    },

    inbox(query: InboxQuery): Paginated<ChatConversationSummary> & { unreadTotal: number } {
      const where = query.status === "all" ? "" : "WHERE c.status = ?";
      const params = query.status === "all" ? [] : [query.status];
      const { total } = db.prepare(`SELECT COUNT(*) AS total FROM chat_conversations c ${where}`).get(...params) as {
        total: number;
      };
      const rows = db
        .prepare(
          `${SUMMARY_SELECT} ${where}
           ORDER BY (unread_count > 0) DESC, c.last_message_at DESC, c.created_at DESC
           LIMIT ? OFFSET ?`,
        )
        .all(...params, query.limit, (query.page - 1) * query.limit) as SummaryRow[];
      const { unreadTotal } = db
        .prepare(
          `SELECT COUNT(*) AS unreadTotal FROM chat_messages m
             JOIN chat_conversations c ON c.id = m.conversation_id
           WHERE m.sender = 'visitor' AND m.id > c.admin_last_read_id`,
        )
        .get() as { unreadTotal: number };
      const now = clock().getTime();
      return {
        ...paginate(
          rows.map((r) => toSummary(r, now)),
          query.page,
          query.limit,
          total,
        ),
        unreadTotal,
      };
    },

    /** Détail admin : ne marque pas comme lu. */
    adminConversation(id: string, after: number): { conversation: ChatConversationSummary; messages: ChatMessage[] } {
      const conversation = getSummary(id);
      return { conversation, messages: listMessages(id, after) };
    },

    adminSend(id: string, text: string): ChatMessage {
      return db.transaction(() => {
        const row = getConversation(id);
        assertOpen(row);
        const message = addMessage(id, "admin", text);
        markAllRead.run(id, id);
        return message;
      })();
    },

    update(id: string, input: UpdateConversationBody): ChatConversationSummary {
      return db.transaction(() => {
        getConversation(id);
        if (input.status) db.prepare("UPDATE chat_conversations SET status = ? WHERE id = ?").run(input.status, id);
        if (input.read) markAllRead.run(id, id);
        return getSummary(id);
      })();
    },

    remove(id: string): void {
      if (!isConversationId(id)) throw notFoundError(CONVERSATION_NOT_FOUND);
      db.transaction(() => {
        db.prepare("DELETE FROM chat_messages WHERE conversation_id = ?").run(id);
        const result = db.prepare("DELETE FROM chat_conversations WHERE id = ?").run(id);
        if (result.changes === 0) throw notFoundError(CONVERSATION_NOT_FOUND);
      })();
    },
  };
}

export type ChatService = ReturnType<typeof createChatService>;

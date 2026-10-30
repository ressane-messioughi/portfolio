import type { Db } from "../db/connection.js";
import type { ContactInput, MessageListQuery } from "../schemas/contact.js";
import { notFoundError } from "../utils/HttpError.js";
import type { Logger } from "../utils/logger.js";
import { buildContactEmail, type Mailer } from "./mailer.js";
import { paginate, type Paginated } from "./pagination.js";

export type ContactMessage = {
  id: number;
  name: string | null;
  email: string;
  subject: string;
  message: string;
  delivered: boolean;
  read: boolean;
  createdAt: string;
};

type MessageRow = {
  id: number;
  name: string | null;
  email: string;
  subject: string;
  message: string;
  delivered: number;
  read: number;
  created_at: string;
};

const toMessage = (row: MessageRow): ContactMessage => ({
  id: row.id,
  name: row.name,
  email: row.email,
  subject: row.subject,
  message: row.message,
  delivered: row.delivered === 1,
  read: row.read === 1,
  createdAt: row.created_at,
});

export function createContactService(db: Db, mailer: Mailer, logger?: Logger) {
  const findRowById = (id: number) =>
    db.prepare("SELECT * FROM contact_messages WHERE id = ?").get(id) as MessageRow | undefined;

  return {
    /** Pot de miel rempli → rien n'est stocké ni envoyé. Sinon stockage, puis envoi SMTP best-effort. */
    async submit(input: ContactInput): Promise<{ ok: true; delivered: boolean }> {
      if (input.website && input.website.trim() !== "") {
        logger?.warn("message de contact ignoré (pot de miel rempli)");
        return { ok: true, delivered: false };
      }

      const result = db
        .prepare(
          `INSERT INTO contact_messages (name, email, subject, message, delivered, read, created_at)
           VALUES (?, ?, ?, ?, 0, 0, ?)`,
        )
        .run(input.name ?? null, input.email, input.subject, input.message, new Date().toISOString());
      const id = Number(result.lastInsertRowid);

      if (!mailer.enabled) return { ok: true, delivered: false };

      try {
        await mailer.send(buildContactEmail(input));
        db.prepare("UPDATE contact_messages SET delivered = 1 WHERE id = ?").run(id);
        return { ok: true, delivered: true };
      } catch (err) {
        logger?.error({ err, messageId: id }, "échec de l'envoi SMTP du message de contact");
        return { ok: true, delivered: false };
      }
    },

    list(query: MessageListQuery): Paginated<ContactMessage> {
      const whereSql = query.unread ? "WHERE read = 0" : "";
      const { total } = db.prepare(`SELECT COUNT(*) AS total FROM contact_messages ${whereSql}`).get() as {
        total: number;
      };
      const rows = db
        .prepare(`SELECT * FROM contact_messages ${whereSql} ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?`)
        .all(query.limit, (query.page - 1) * query.limit) as MessageRow[];
      return paginate(rows.map(toMessage), query.page, query.limit, total);
    },

    setRead(id: number, read: boolean): ContactMessage {
      const result = db.prepare("UPDATE contact_messages SET read = ? WHERE id = ?").run(read ? 1 : 0, id);
      if (result.changes === 0) throw notFoundError("Message introuvable.");
      return toMessage(findRowById(id)!);
    },

    remove(id: number): void {
      const result = db.prepare("DELETE FROM contact_messages WHERE id = ?").run(id);
      if (result.changes === 0) throw notFoundError("Message introuvable.");
    },
  };
}

export type ContactService = ReturnType<typeof createContactService>;

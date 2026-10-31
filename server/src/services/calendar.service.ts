import type { Db } from "../db/connection.js";
import type { BookInput, CreateItemInput, RangeQuery, UpdateItemInput } from "../schemas/calendar.js";
import { HttpError, notFoundError } from "../utils/HttpError.js";
import { buildBookingEmail, type Mailer } from "./mailer.js";

type Row = {
  id: number;
  kind: "slot" | "event";
  starts_at: string;
  ends_at: string;
  title: string;
  note: string;
  color: string;
  booker_name: string | null;
  booker_email: string | null;
  booker_message: string | null;
  booked_at: string | null;
  created_at: string;
};

export type CalendarItem = {
  id: number;
  kind: "slot" | "event";
  startsAt: string;
  endsAt: string;
  title: string;
  note: string;
  color: string;
  booking: { name: string; email: string; message: string; bookedAt: string } | null;
  createdAt: string;
};
export type PublicSlot = { id: number; startsAt: string; endsAt: string; title: string };

const toItem = (r: Row): CalendarItem => ({
  id: r.id,
  kind: r.kind,
  startsAt: r.starts_at,
  endsAt: r.ends_at,
  title: r.title,
  note: r.note,
  color: r.color,
  booking: r.booker_name
    ? { name: r.booker_name, email: r.booker_email ?? "", message: r.booker_message ?? "", bookedAt: r.booked_at ?? "" }
    : null,
  createdAt: r.created_at,
});

const WEEK_MS = 7 * 24 * 3600_000;
const DAY_MS = 24 * 3600_000;
/** Les visiteurs voient les créneaux libres des 90 prochains jours. */
const PUBLIC_HORIZON_DAYS = 90;

/** v1.13 — Calendrier : créneaux réservables (kind « slot ») et événements privés de l'admin (« event »). */
export function createCalendarService(
  db: Db,
  mailer: Mailer,
  deps: { timezone?: string; now?: () => Date; logger?: { error: (o: object, m: string) => void } } = {},
) {
  const now = deps.now ?? (() => new Date());
  const whenFormat = new Intl.DateTimeFormat("fr-FR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: deps.timezone ?? "Europe/Paris",
  });
  const get = (id: number) => db.prepare("SELECT * FROM calendar_items WHERE id = ?").get(id) as Row | undefined;
  const mustGet = (id: number) => {
    const row = get(id);
    if (!row) throw notFoundError("Élément introuvable.");
    return row;
  };

  return {
    /** Admin : tout ce qui chevauche la période (par défaut : 6 semaines autour d'aujourd'hui). */
    list(range: RangeQuery): CalendarItem[] {
      const from = range.from ?? new Date(now().getTime() - 3 * WEEK_MS).toISOString();
      const to = range.to ?? new Date(now().getTime() + 3 * WEEK_MS).toISOString();
      const rows = db
        .prepare("SELECT * FROM calendar_items WHERE ends_at > ? AND starts_at < ? ORDER BY starts_at, id LIMIT 2000")
        .all(from, to) as Row[];
      return rows.map(toItem);
    },

    /** Public : créneaux libres à venir, sans aucune information sur les autres réservations. */
    openSlots(): PublicSlot[] {
      const from = now().toISOString();
      const to = new Date(now().getTime() + PUBLIC_HORIZON_DAYS * DAY_MS).toISOString();
      const rows = db
        .prepare(
          "SELECT * FROM calendar_items WHERE kind = 'slot' AND booker_name IS NULL AND starts_at > ? AND starts_at < ? ORDER BY starts_at, id LIMIT 500",
        )
        .all(from, to) as Row[];
      return rows.map((r) => ({ id: r.id, startsAt: r.starts_at, endsAt: r.ends_at, title: r.title }));
    },

    create(input: CreateItemInput): CalendarItem[] {
      const insert = db.prepare(
        `INSERT INTO calendar_items (kind, starts_at, ends_at, title, note, color, created_at)
         VALUES (@kind, @startsAt, @endsAt, @title, @note, @color, @createdAt)`,
      );
      const createdAt = now().toISOString();
      const ids = db.transaction(() => {
        const out: number[] = [];
        for (let w = 0; w <= input.repeatWeeks; w += 1) {
          const shift = w * WEEK_MS;
          out.push(
            Number(
              insert.run({
                kind: input.kind,
                startsAt: new Date(Date.parse(input.startsAt) + shift).toISOString(),
                endsAt: new Date(Date.parse(input.endsAt) + shift).toISOString(),
                title: input.title,
                note: input.note,
                color: input.color,
                createdAt,
              }).lastInsertRowid,
            ),
          );
        }
        return out;
      })();
      return ids.map((id) => toItem(mustGet(id)));
    },

    update(id: number, patch: UpdateItemInput): CalendarItem {
      const row = mustGet(id);
      const next = {
        kind: patch.kind ?? row.kind,
        startsAt: patch.startsAt ?? row.starts_at,
        endsAt: patch.endsAt ?? row.ends_at,
        title: patch.title ?? row.title,
        note: patch.note ?? row.note,
        color: patch.color ?? row.color,
      };
      if (next.endsAt <= next.startsAt) {
        throw new HttpError(400, "VALIDATION_ERROR", "La fin doit suivre le début.", [
          { path: "endsAt", message: "La fin doit suivre le début." },
        ]);
      }
      db.prepare(
        "UPDATE calendar_items SET kind = @kind, starts_at = @startsAt, ends_at = @endsAt, title = @title, note = @note, color = @color WHERE id = @id",
      ).run({ ...next, id });
      return toItem(mustGet(id));
    },

    /** Annule la réservation : le créneau redevient libre. */
    release(id: number): CalendarItem {
      mustGet(id);
      db.prepare(
        "UPDATE calendar_items SET booker_name = NULL, booker_email = NULL, booker_message = NULL, booked_at = NULL WHERE id = ?",
      ).run(id);
      return toItem(mustGet(id));
    },

    remove(id: number): void {
      if (db.prepare("DELETE FROM calendar_items WHERE id = ?").run(id).changes === 0) throw notFoundError("Élément introuvable.");
    },

    /** Réservation atomique : un créneau libre et à venir, sinon 409 (déjà pris) ou 404. */
    async book(id: number, input: BookInput): Promise<PublicSlot> {
      const row = get(id);
      if (!row || row.kind !== "slot") throw notFoundError("Créneau introuvable.");
      const at = now().toISOString();
      const done = db
        .prepare(
          `UPDATE calendar_items SET booker_name = ?, booker_email = ?, booker_message = ?, booked_at = ?
           WHERE id = ? AND kind = 'slot' AND booker_name IS NULL AND starts_at > ?`,
        )
        .run(input.name, input.email, input.message, at, id, at).changes;
      if (done === 0) throw new HttpError(409, "SLOT_TAKEN", "Ce créneau vient d'être réservé ou n'est plus disponible.");
      const when = whenFormat.format(new Date(row.starts_at));
      try {
        await mailer.send(buildBookingEmail({ ...input, when }));
      } catch (err) {
        deps.logger?.error({ err }, "échec de la notification de rendez-vous");
      }
      return { id: row.id, startsAt: row.starts_at, endsAt: row.ends_at, title: row.title };
    },
  };
}

export type CalendarService = ReturnType<typeof createCalendarService>;

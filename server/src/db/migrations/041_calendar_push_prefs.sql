-- v1.13 : Calendrier (créneaux réservables par les visiteurs, événements privés de l'admin)
-- et préférences des notifications push (un interrupteur par type d'événement).
CREATE TABLE calendar_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL DEFAULT 'slot' CHECK (kind IN ('slot', 'event')),
  starts_at TEXT NOT NULL,
  ends_at TEXT NOT NULL,
  title TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  color TEXT NOT NULL DEFAULT 'orange',
  booker_name TEXT,
  booker_email TEXT,
  booker_message TEXT,
  booked_at TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_calendar_items_start ON calendar_items (starts_at);

CREATE TABLE push_prefs (
  event TEXT PRIMARY KEY,
  enabled INTEGER NOT NULL DEFAULT 1
);

-- v1.13 : abonnements Web Push des appareils de l'admin (ordinateur, iPhone en app d'écran d'accueil).
CREATE TABLE push_subscriptions (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  endpoint     TEXT    NOT NULL UNIQUE CHECK (length(endpoint) <= 1000),
  p256dh       TEXT    NOT NULL CHECK (length(p256dh) <= 200),
  auth         TEXT    NOT NULL CHECK (length(auth) <= 100),
  label        TEXT    NOT NULL DEFAULT '' CHECK (length(label) <= 80),
  created_at   TEXT    NOT NULL,
  last_used_at TEXT,
  failures     INTEGER NOT NULL DEFAULT 0
);

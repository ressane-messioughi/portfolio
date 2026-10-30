-- v1.12 (API §6 quindecies) : connexions du menu Wi-Fi (saisie manuelle, aucune intégration LinkedIn).
CREATE TABLE connections (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  first_name   TEXT    NOT NULL CHECK (length(first_name) BETWEEN 1 AND 60),
  last_name    TEXT    NOT NULL CHECK (length(last_name) BETWEEN 1 AND 60),
  role         TEXT    CHECK (role IS NULL OR length(role) <= 120),
  photo_url    TEXT    CHECK (photo_url IS NULL OR length(photo_url) <= 500),
  linkedin_url TEXT    NOT NULL CHECK (length(linkedin_url) <= 500),
  signal       INTEGER NOT NULL DEFAULT 3 CHECK (signal IN (1, 2, 3)),
  sort_order   INTEGER NOT NULL DEFAULT 0,
  created_at   TEXT    NOT NULL,
  updated_at   TEXT    NOT NULL
);
CREATE INDEX connections_order ON connections (sort_order, id);

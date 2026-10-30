-- v1.7.1 (décision utilisateur) : plus de Spotify → colonne supprimée (clé ignorée en PATCH, jamais renvoyée).
ALTER TABLE site_settings DROP COLUMN spotify;

-- v1.7.1 (API §6 septies) : bibliothèque audio de l'app Musique.
CREATE TABLE tracks (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  title        TEXT    NOT NULL,
  artist       TEXT    NOT NULL,
  album        TEXT,
  url          TEXT    NOT NULL,
  cover_url    TEXT,
  duration_sec INTEGER CHECK (duration_sec IS NULL OR duration_sec BETWEEN 1 AND 86400),
  published    INTEGER NOT NULL DEFAULT 1 CHECK (published IN (0, 1)),
  sort_order   INTEGER NOT NULL DEFAULT 0,
  created_at   TEXT    NOT NULL,
  updated_at   TEXT    NOT NULL
);

CREATE INDEX tracks_order ON tracks (sort_order, id);

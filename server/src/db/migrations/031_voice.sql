-- v1.12 (API §6 quindecies) : messages vocaux. Fichier privé `<dossier de la base>/voice/<file>` (jamais sous /uploads).
CREATE TABLE voice_messages (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  file         TEXT    NOT NULL UNIQUE CHECK (length(file) <= 60),
  mime         TEXT    NOT NULL CHECK (mime IN ('audio/webm', 'audio/ogg', 'audio/mp4')),
  size_bytes   INTEGER NOT NULL CHECK (size_bytes > 0),
  duration_sec REAL    NOT NULL CHECK (duration_sec > 0 AND duration_sec <= 120),
  name         TEXT    CHECK (name IS NULL OR length(name) <= 80),
  email        TEXT    CHECK (email IS NULL OR length(email) <= 254),
  listened     INTEGER NOT NULL DEFAULT 0 CHECK (listened IN (0, 1)),
  created_at   TEXT    NOT NULL
);
CREATE INDEX voice_messages_created ON voice_messages (created_at);
CREATE INDEX voice_messages_unread ON voice_messages (listened) WHERE listened = 0;

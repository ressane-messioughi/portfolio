-- v1.10 (API §6 duodecies) : parcours et replay, reliés à la visite (session = visite, id aléatoire).
CREATE TABLE journey_events (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  visit_id   TEXT    NOT NULL,
  type       TEXT    NOT NULL CHECK (type IN ('page', 'app', 'safari')),
  at         TEXT    NOT NULL,
  data_json  TEXT    NOT NULL CHECK (json_valid(data_json) AND json_type(data_json) = 'object'),
  created_at TEXT    NOT NULL
);
CREATE INDEX journey_events_visit ON journey_events (visit_id, at);
CREATE INDEX journey_events_created ON journey_events (created_at);

-- Chunks rrweb stockés compressés (gzip, tels que reçus) avec leur taille décompressée.
CREATE TABLE replay_chunks (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  visit_id      TEXT    NOT NULL,
  seq           INTEGER NOT NULL CHECK (seq BETWEEN 0 AND 9999),
  data          BLOB    NOT NULL,
  size_bytes    INTEGER NOT NULL CHECK (size_bytes >= 0),
  raw_bytes     INTEGER NOT NULL CHECK (raw_bytes >= 0),
  first_ts      INTEGER,
  last_ts       INTEGER,
  created_at    TEXT    NOT NULL,
  UNIQUE (visit_id, seq)
);
CREATE INDEX replay_chunks_created ON replay_chunks (created_at);

-- Historique Terminal relié au parcours par `session_id` = id de visite.
CREATE INDEX IF NOT EXISTS terminal_history_session ON terminal_history (session_id);

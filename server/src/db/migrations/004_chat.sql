-- Chat visiteur ↔ admin (API v1.4.1 §6 ter). Identifiant de conversation = UUID v4 généré par le serveur.

CREATE TABLE chat_conversations (
  id                   TEXT    PRIMARY KEY,
  name                 TEXT,
  email                TEXT,
  status               TEXT    NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
  visitor_token_hash   TEXT    NOT NULL,              -- SHA-256 hex du jeton visiteur
  admin_last_read_id   INTEGER NOT NULL DEFAULT 0,    -- messages visiteur d'id > valeur = non lus
  visitor_last_seen_at TEXT,                          -- dernier ping de présence
  last_message_at      TEXT    NOT NULL,
  notified_at          TEXT,                          -- dernière notification e-mail (max 1 / 15 min)
  created_at           TEXT    NOT NULL
);

CREATE TABLE chat_messages (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,  -- curseur `after`, croissant dans toute la base
  conversation_id TEXT    NOT NULL REFERENCES chat_conversations (id) ON DELETE CASCADE,
  sender          TEXT    NOT NULL CHECK (sender IN ('visitor', 'admin')),
  text            TEXT    NOT NULL,
  created_at      TEXT    NOT NULL
);

CREATE INDEX idx_chat_messages_conversation ON chat_messages (conversation_id, id);
CREATE INDEX idx_chat_conversations_last_message ON chat_conversations (last_message_at);

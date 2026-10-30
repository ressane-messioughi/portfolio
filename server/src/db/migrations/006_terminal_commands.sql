-- Terminal : commandes déclaratives (API v1.6 §6 quater). AUCUNE exécution serveur :
-- `action` est une donnée JSON (union print | open-app | open-url | sequence) validée par zod, interprétée par le client.
-- `aliases` : tableau JSON ; l'unicité nom/alias entre commandes est vérifiée par le service (409 COMMAND_TAKEN).

CREATE TABLE terminal_commands (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  name        TEXT    NOT NULL UNIQUE,
  aliases     TEXT    NOT NULL DEFAULT '[]' CHECK (json_valid(aliases) AND json_type(aliases) = 'array'),
  description TEXT    NOT NULL DEFAULT '',
  action      TEXT    NOT NULL CHECK (json_valid(action) AND json_type(action) = 'object'),
  enabled     INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
  sort_order  INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT    NOT NULL,
  updated_at  TEXT    NOT NULL
);

CREATE INDEX terminal_commands_order ON terminal_commands (sort_order, id);

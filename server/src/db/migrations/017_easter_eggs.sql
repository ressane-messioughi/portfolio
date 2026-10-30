-- v1.10 (API §6 decies) : easter eggs. Table dédiée ; déclencheur et étapes en JSON validés par zod (schemas/actions.ts).
-- AUCUNE exécution serveur. `trigger_key` = forme canonique du déclencheur pour l'unicité entre eggs
-- ("cmd:<nom>" pour terminal, "seq:<touches>" pour keys et word) ; NULL pour clicks, date, visits.
CREATE TABLE easter_eggs (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  name         TEXT    NOT NULL CHECK (length(name) BETWEEN 1 AND 60),
  description  TEXT    NOT NULL DEFAULT '' CHECK (length(description) <= 200),
  enabled      INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
  frequency    TEXT    NOT NULL DEFAULT 'always' CHECK (frequency IN ('once', 'always')),
  trigger_type TEXT    NOT NULL CHECK (trigger_type IN ('terminal', 'keys', 'word', 'clicks', 'date', 'visits')),
  trigger_json TEXT    NOT NULL CHECK (json_valid(trigger_json) AND json_type(trigger_json) = 'object'),
  trigger_key  TEXT,
  steps_json   TEXT    NOT NULL CHECK (json_valid(steps_json) AND json_type(steps_json) = 'array'),
  hit_count    INTEGER NOT NULL DEFAULT 0 CHECK (hit_count >= 0),
  last_hit_at  TEXT,
  created_at   TEXT    NOT NULL,
  updated_at   TEXT    NOT NULL
);

CREATE UNIQUE INDEX easter_eggs_trigger_key ON easter_eggs (trigger_key) WHERE trigger_key IS NOT NULL;

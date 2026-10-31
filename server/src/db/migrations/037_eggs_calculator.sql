-- v1.13 : déclencheur d'easter egg « calculator » (calcul tapé dans la Calculatrice) → reconstruction de la table.
CREATE TABLE easter_eggs_v113 (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  name         TEXT    NOT NULL CHECK (length(name) BETWEEN 1 AND 60),
  description  TEXT    NOT NULL DEFAULT '' CHECK (length(description) <= 200),
  enabled      INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
  frequency    TEXT    NOT NULL DEFAULT 'always' CHECK (frequency IN ('once', 'always')),
  trigger_type TEXT    NOT NULL CHECK (trigger_type IN ('terminal', 'keys', 'word', 'clicks', 'date', 'visits', 'geo', 'fibonacci', 'calculator')),
  trigger_json TEXT    NOT NULL CHECK (json_valid(trigger_json) AND json_type(trigger_json) = 'object'),
  trigger_key  TEXT,
  steps_json   TEXT    NOT NULL CHECK (json_valid(steps_json) AND json_type(steps_json) = 'array'),
  hit_count    INTEGER NOT NULL DEFAULT 0 CHECK (hit_count >= 0),
  last_hit_at  TEXT,
  created_at   TEXT    NOT NULL,
  updated_at   TEXT    NOT NULL
);
INSERT INTO easter_eggs_v113 SELECT id, name, description, enabled, frequency, trigger_type, trigger_json, trigger_key, steps_json,
                                    hit_count, last_hit_at, created_at, updated_at FROM easter_eggs;
DROP TABLE easter_eggs;
ALTER TABLE easter_eggs_v113 RENAME TO easter_eggs;
CREATE UNIQUE INDEX easter_eggs_trigger_key ON easter_eggs (trigger_key) WHERE trigger_key IS NOT NULL;

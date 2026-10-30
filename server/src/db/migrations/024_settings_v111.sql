-- v1.11 (API §6 quattuordecies) : réglages theme, skull, assistant, savedThemes, recommendations (défauts appliqués à la
-- lecture, CONTENT §15) ; déclencheurs d'eggs geo et fibonacci ; `geo` réservée ; commandes skull et rcode ; texte d'information.
ALTER TABLE site_settings ADD COLUMN theme TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(theme));
ALTER TABLE site_settings ADD COLUMN skull TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(skull));
ALTER TABLE site_settings ADD COLUMN assistant TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(assistant));
ALTER TABLE site_settings ADD COLUMN saved_themes TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(saved_themes));
ALTER TABLE site_settings ADD COLUMN recommendations TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(recommendations));

-- `geo` devient une commande intégrée réservée (GPS du Terminal) : une commande admin `geo` est renommée `geo-old`
-- (si ce nom est libre) ; un alias `geo` est renommé de même, ou retiré si `geo-old` est déjà pris.
UPDATE terminal_commands SET name = 'geo-old', updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
 WHERE name = 'geo'
   AND NOT EXISTS (SELECT 1 FROM terminal_commands WHERE name = 'geo-old');
UPDATE terminal_commands
   SET aliases = (SELECT json_group_array(CASE WHEN a.value = 'geo' THEN 'geo-old' ELSE a.value END)
                    FROM json_each(terminal_commands.aliases) AS a),
       updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
 WHERE EXISTS (SELECT 1 FROM json_each(terminal_commands.aliases) AS a WHERE a.value = 'geo')
   AND NOT EXISTS (SELECT 1 FROM terminal_commands AS t, json_each(t.aliases) AS b WHERE b.value = 'geo-old')
   AND NOT EXISTS (SELECT 1 FROM terminal_commands WHERE name = 'geo-old' AND id <> terminal_commands.id);
UPDATE terminal_commands
   SET aliases = (SELECT json_group_array(a.value) FROM json_each(terminal_commands.aliases) AS a WHERE a.value <> 'geo')
 WHERE EXISTS (SELECT 1 FROM json_each(terminal_commands.aliases) AS a WHERE a.value = 'geo');

-- privacy.noticeText : texte STOCKÉ égal à l'ancien défaut v1.10 → défaut v1.11 et noticeVersion + 1 (notification réaffichée) ;
-- texte personnalisé inchangé ; '{}' (jamais réglé, dont base neuve) → défaut v1.11 à la lecture, noticeVersion 1.
UPDATE site_settings
   SET privacy = json_set(privacy, '$.noticeText', 'Ce portfolio enregistre votre parcours (pages, applications, commandes du Terminal, sites ouverts dans Safari, rejeu de session de l''écran) pour l''améliorer. Les mots de passe, le formulaire de contact et la messagerie ne sont jamais enregistrés. En savoir plus',
                          '$.noticeVersion', COALESCE(json_extract(privacy, '$.noticeVersion'), 1) + 1)
 WHERE CASE WHEN json_valid(privacy) AND json_type(privacy) = 'object'
            THEN json_extract(privacy, '$.noticeText') IS 'Ce portfolio enregistre votre parcours (pages, applications, commandes du Terminal, sites ouverts dans Safari, rejeu de session) pour l''améliorer. Aucun champ de formulaire n''est enregistré. En savoir plus'
            ELSE 0 END;

-- Eggs : nouvelle contrainte de type (geo, fibonacci) → reconstruction de la table, données conservées.
CREATE TABLE easter_eggs_v111 (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  name         TEXT    NOT NULL CHECK (length(name) BETWEEN 1 AND 60),
  description  TEXT    NOT NULL DEFAULT '' CHECK (length(description) <= 200),
  enabled      INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
  frequency    TEXT    NOT NULL DEFAULT 'always' CHECK (frequency IN ('once', 'always')),
  trigger_type TEXT    NOT NULL CHECK (trigger_type IN ('terminal', 'keys', 'word', 'clicks', 'date', 'visits', 'geo', 'fibonacci')),
  trigger_json TEXT    NOT NULL CHECK (json_valid(trigger_json) AND json_type(trigger_json) = 'object'),
  trigger_key  TEXT,
  steps_json   TEXT    NOT NULL CHECK (json_valid(steps_json) AND json_type(steps_json) = 'array'),
  hit_count    INTEGER NOT NULL DEFAULT 0 CHECK (hit_count >= 0),
  last_hit_at  TEXT,
  created_at   TEXT    NOT NULL,
  updated_at   TEXT    NOT NULL
);
INSERT INTO easter_eggs_v111 SELECT id, name, description, enabled, frequency, trigger_type, trigger_json, trigger_key, steps_json,
                                    hit_count, last_hit_at, created_at, updated_at FROM easter_eggs;
DROP TABLE easter_eggs;
ALTER TABLE easter_eggs_v111 RENAME TO easter_eggs;
CREATE UNIQUE INDEX easter_eggs_trigger_key ON easter_eggs (trigger_key) WHERE trigger_key IS NOT NULL;
-- Egg déclenché par la commande `geo` (désormais réservée) → `geo-old` si ce nom est libre partout.
UPDATE easter_eggs
   SET trigger_json = json_set(trigger_json, '$.command', 'geo-old'), trigger_key = 'cmd:geo-old',
       updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
 WHERE trigger_key = 'cmd:geo'
   AND NOT EXISTS (SELECT 1 FROM easter_eggs WHERE trigger_key = 'cmd:geo-old')
   AND NOT EXISTS (SELECT 1 FROM terminal_commands WHERE name = 'geo-old')
   AND NOT EXISTS (SELECT 1 FROM terminal_commands AS t, json_each(t.aliases) AS a WHERE a.value = 'geo-old');

-- Commandes skull et rcode (générées depuis TERMINAL_COMMANDS_V111) : base existante seulement (table vide = le seed les insère),
-- ignorées si le nom est déjà pris par une commande (nom ou alias) ou par le déclencheur terminal d'un egg.
CREATE TEMP TABLE v111_seed (idx INTEGER, name TEXT, aliases TEXT, description TEXT, action TEXT, hidden INTEGER);
INSERT INTO v111_seed (idx, name, aliases, description, action, hidden) VALUES
  (0, 'skull', '[]', 'Bras et main en 3D', '{"type":"open-app","appId":"skull"}', 0),
  (1, 'rcode', '[]', 'Ressane Code', '{"type":"open-app","appId":"assistant"}', 0);

CREATE TEMP TABLE v111_base AS
  SELECT COUNT(*) AS n, COALESCE(MAX(sort_order), -1) AS m FROM terminal_commands;

CREATE TEMP TABLE v111_taken AS
  SELECT name AS word FROM terminal_commands
  UNION SELECT a.value FROM terminal_commands, json_each(terminal_commands.aliases) AS a
  UNION SELECT substr(trigger_key, 5) FROM easter_eggs WHERE trigger_key LIKE 'cmd:%';

INSERT INTO terminal_commands (name, aliases, description, action, enabled, hidden, trigger_keys, sort_order, created_at, updated_at)
SELECT s.name, s.aliases, s.description, s.action, 1, s.hidden, NULL, b.m + 1 + s.idx,
       strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
  FROM v111_seed AS s, v111_base AS b
 WHERE b.n > 0
   AND s.name NOT IN (SELECT word FROM v111_taken)
 ORDER BY s.idx;

DROP TABLE v111_seed;
DROP TABLE v111_base;
DROP TABLE v111_taken;

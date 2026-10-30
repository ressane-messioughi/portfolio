-- v1.12 (API §6 quindecies) : réglages statusBar et voice (défauts appliqués à la lecture, CONTENT §16) ;
-- commandes Terminal livre, corbeille, memo.
ALTER TABLE site_settings ADD COLUMN status_bar TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(status_bar));
ALTER TABLE site_settings ADD COLUMN voice TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(voice));

-- Commandes (générées depuis TERMINAL_COMMANDS_V112) : base existante seulement (table vide = le seed les insère),
-- ignorées si le nom est déjà pris par une commande (nom ou alias) ou par le déclencheur terminal d'un egg.
CREATE TEMP TABLE v112_seed (idx INTEGER, name TEXT, aliases TEXT, description TEXT, action TEXT, hidden INTEGER);
INSERT INTO v112_seed (idx, name, aliases, description, action, hidden) VALUES
  (0, 'livre', '[]', 'Ouvrir le Livre (bandes dessinées)', '{"type":"open-app","appId":"book"}', 0),
  (1, 'corbeille', '[]', 'Ouvrir la Corbeille', '{"type":"open-app","appId":"trash"}', 0),
  (2, 'memo', '[]', 'Laisser un mémo vocal', '{"type":"open-app","appId":"voice"}', 0);

CREATE TEMP TABLE v112_base AS
  SELECT COUNT(*) AS n, COALESCE(MAX(sort_order), -1) AS m FROM terminal_commands;

CREATE TEMP TABLE v112_taken AS
  SELECT name AS word FROM terminal_commands
  UNION SELECT a.value FROM terminal_commands, json_each(terminal_commands.aliases) AS a
  UNION SELECT substr(trigger_key, 5) FROM easter_eggs WHERE trigger_key LIKE 'cmd:%';

INSERT INTO terminal_commands (name, aliases, description, action, enabled, hidden, trigger_keys, sort_order, created_at, updated_at)
SELECT s.name, s.aliases, s.description, s.action, 1, s.hidden, NULL, b.m + 1 + s.idx,
       strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
  FROM v112_seed AS s, v112_base AS b
 WHERE b.n > 0
   AND s.name NOT IN (SELECT word FROM v112_taken)
 ORDER BY s.idx;

DROP TABLE v112_seed;
DROP TABLE v112_base;
DROP TABLE v112_taken;

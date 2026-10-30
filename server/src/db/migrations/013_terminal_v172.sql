-- v1.7.2 (API §6 quater) : commandes cachées (easter eggs) et déclencheurs clavier secrets.
-- `trigger` est un mot réservé SQL : colonne `trigger_keys` (tableau JSON de touches, ou NULL).
ALTER TABLE terminal_commands ADD COLUMN hidden INTEGER NOT NULL DEFAULT 0 CHECK (hidden IN (0, 1));
ALTER TABLE terminal_commands ADD COLUMN trigger_keys TEXT CHECK (trigger_keys IS NULL OR (json_valid(trigger_keys) AND json_type(trigger_keys) = 'array'));

-- CONTENT §9 « Ajouts v1.7.2 » : insérés UNE fois sur une base existante (table vide = base neuve : le seed les insère).
-- Commande ignorée si son nom, un alias ou son déclencheur est déjà pris. Contenu généré depuis TERMINAL_COMMANDS_V172 (db/seed.ts).
CREATE TEMP TABLE v172_seed (idx INTEGER, name TEXT, aliases TEXT, description TEXT, action TEXT, hidden INTEGER, trigger_keys TEXT);
INSERT INTO v172_seed (idx, name, aliases, description, action, hidden, trigger_keys) VALUES
  (0, 'google', '[]', 'Rechercher sur le web', '{"type":"open-url","url":"https://www.google.com/search?q={args}","inSafari":true}', 0, NULL),
  (1, 'open', '[]', 'Ouvrir un site (ex. open github.com)', '{"type":"open-url","url":"https://{1}","inSafari":true}', 0, NULL),
  (2, 'sudo', '[]', '', '{"type":"sequence","steps":[{"type":"print","lines":["Bien essayé 😉"]},{"type":"effect","effect":"shake","durationMs":800}]}', 1, NULL),
  (3, 'matrix', '[]', '', '{"type":"effect","effect":"matrix","durationMs":6000}', 1, NULL),
  (4, 'konami', '[]', '', '{"type":"sequence","steps":[{"type":"effect","effect":"confetti","durationMs":4000},{"type":"print","lines":["{green}Code Konami activé !{/}"]}]}', 1, '["ArrowUp","ArrowUp","ArrowDown","ArrowDown","ArrowLeft","ArrowRight","ArrowLeft","ArrowRight","b","a"]');

CREATE TEMP TABLE v172_base AS
  SELECT COUNT(*) AS n, COALESCE(MAX(sort_order), -1) AS m FROM terminal_commands;

CREATE TEMP TABLE v172_taken AS
  SELECT name AS word FROM terminal_commands
  UNION SELECT a.value FROM terminal_commands, json_each(terminal_commands.aliases) AS a;

CREATE TEMP TABLE v172_triggers AS
  SELECT (SELECT group_concat(k.value, ' ') FROM json_each(t.trigger_keys) AS k) AS seq
    FROM terminal_commands AS t WHERE t.trigger_keys IS NOT NULL;

INSERT INTO terminal_commands (name, aliases, description, action, enabled, hidden, trigger_keys, sort_order, created_at, updated_at)
SELECT s.name, s.aliases, s.description, s.action, 1, s.hidden, s.trigger_keys, b.m + 1 + s.idx,
       strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
  FROM v172_seed AS s, v172_base AS b
 WHERE b.n > 0
   AND s.name NOT IN (SELECT word FROM v172_taken)
   AND NOT EXISTS (SELECT 1 FROM json_each(s.aliases) AS a WHERE a.value IN (SELECT word FROM v172_taken))
   AND (s.trigger_keys IS NULL
        OR (SELECT group_concat(k.value, ' ') FROM json_each(s.trigger_keys) AS k) NOT IN (SELECT seq FROM v172_triggers))
 ORDER BY s.idx;

DROP TABLE v172_seed;
DROP TABLE v172_base;
DROP TABLE v172_taken;
DROP TABLE v172_triggers;

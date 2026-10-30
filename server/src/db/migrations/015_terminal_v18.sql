-- v1.8 (CONTENT §9 « Ajouts v1.8 ») : commandes youtube, play, pause, next, prev insérées UNE fois sur une base existante
-- (table vide = base neuve : le seed les insère). Commande ignorée si son nom ou un alias est déjà pris.
-- Contenu généré depuis TERMINAL_COMMANDS_V18 (db/seed.ts).
CREATE TEMP TABLE v18_seed (idx INTEGER, name TEXT, aliases TEXT, description TEXT, action TEXT, hidden INTEGER);
INSERT INTO v18_seed (idx, name, aliases, description, action, hidden) VALUES
  (0, 'youtube', '["yt"]', 'Vidéo ou recherche YouTube (ex. youtube https://youtu.be/…)', '{"type":"open-url","url":"https://www.youtube.com/results?search_query={args}","inSafari":true}', 0),
  (1, 'play', '["music"]', 'Jouer un morceau (ex. play nom du titre)', '{"type":"music","op":"play","track":"{args}"}', 0),
  (2, 'pause', '[]', 'Mettre la musique en pause', '{"type":"music","op":"pause"}', 0),
  (3, 'next', '[]', 'Morceau suivant', '{"type":"music","op":"next"}', 0),
  (4, 'prev', '[]', 'Morceau précédent', '{"type":"music","op":"prev"}', 0);

CREATE TEMP TABLE v18_base AS
  SELECT COUNT(*) AS n, COALESCE(MAX(sort_order), -1) AS m FROM terminal_commands;

CREATE TEMP TABLE v18_taken AS
  SELECT name AS word FROM terminal_commands
  UNION SELECT a.value FROM terminal_commands, json_each(terminal_commands.aliases) AS a;

INSERT INTO terminal_commands (name, aliases, description, action, enabled, hidden, trigger_keys, sort_order, created_at, updated_at)
SELECT s.name, s.aliases, s.description, s.action, 1, s.hidden, NULL, b.m + 1 + s.idx,
       strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
  FROM v18_seed AS s, v18_base AS b
 WHERE b.n > 0
   AND s.name NOT IN (SELECT word FROM v18_taken)
   AND NOT EXISTS (SELECT 1 FROM json_each(s.aliases) AS a WHERE a.value IN (SELECT word FROM v18_taken))
 ORDER BY s.idx;

DROP TABLE v18_seed;
DROP TABLE v18_base;
DROP TABLE v18_taken;

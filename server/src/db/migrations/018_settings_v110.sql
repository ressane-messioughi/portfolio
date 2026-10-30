-- v1.10 (API §6 bis) : accent, bouton CV, widget Visiteurs, mesure d'audience (+ parcours/replay), RGPD. JSON '{}' = défauts appliqués à la lecture.
ALTER TABLE site_settings ADD COLUMN accent_color TEXT NOT NULL DEFAULT 'orange';
ALTER TABLE site_settings ADD COLUMN cv_button TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(cv_button));
ALTER TABLE site_settings ADD COLUMN visitor_widget TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(visitor_widget));
ALTER TABLE site_settings ADD COLUMN analytics TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(analytics));
-- Notification d'information et responsable de traitement (API §6 terdecies).
ALTER TABLE site_settings ADD COLUMN privacy TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(privacy));

-- v1.10 (API §6 quater) : `cv download` devient une commande intégrée réservée. Une commande admin nommée ainsi
-- est renommée `cv download-old` (si ce nom est libre) ; un alias `cv download` est renommé de même.
UPDATE terminal_commands SET name = 'cv download-old', updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
 WHERE name = 'cv download'
   AND NOT EXISTS (SELECT 1 FROM terminal_commands WHERE name = 'cv download-old');
UPDATE terminal_commands
   SET aliases = (SELECT json_group_array(CASE WHEN a.value = 'cv download' THEN 'cv download-old' ELSE a.value END)
                    FROM json_each(terminal_commands.aliases) AS a),
       updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
 WHERE EXISTS (SELECT 1 FROM json_each(terminal_commands.aliases) AS a WHERE a.value = 'cv download');
-- Filet : si `cv download-old` était déjà pris, l'alias réservé est simplement retiré.
UPDATE terminal_commands
   SET aliases = (SELECT json_group_array(a.value) FROM json_each(terminal_commands.aliases) AS a WHERE a.value <> 'cv download')
 WHERE EXISTS (SELECT 1 FROM json_each(terminal_commands.aliases) AS a WHERE a.value = 'cv download');

-- CONTENT §13 : la commande seed `konami` perd son déclencheur Konami (repris par l'easter egg « Code Konami »).
UPDATE terminal_commands SET trigger_keys = NULL, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
 WHERE name = 'konami'
   AND trigger_keys IS NOT NULL
   AND json(trigger_keys) = json('["ArrowUp","ArrowUp","ArrowDown","ArrowDown","ArrowLeft","ArrowRight","ArrowLeft","ArrowRight","b","a"]');

-- CONTENT §13 : easter eggs par défaut, insérés UNE fois (table vide = création par la migration 017). Supprimés ensuite
-- depuis l'Admin = ne reviennent pas. Contenu généré depuis EASTER_EGGS (db/seed.ts), validé par le schéma de l'API.
CREATE TEMP TABLE v110_eggs (name TEXT, description TEXT, enabled INTEGER, frequency TEXT, trigger_type TEXT, trigger_json TEXT, trigger_key TEXT, steps_json TEXT);
INSERT INTO v110_eggs VALUES
  ('Code Konami', '', 1, 'always', 'keys', '{"type":"keys","keys":["ArrowUp","ArrowUp","ArrowDown","ArrowDown","ArrowLeft","ArrowRight","ArrowLeft","ArrowRight","b","a"]}', 'seq:ArrowUp ArrowUp ArrowDown ArrowDown ArrowLeft ArrowRight ArrowLeft ArrowRight b a', '[{"action":{"type":"rain","style":"confetti","emoji":[],"durationMs":4000},"delayMs":0},{"action":{"type":"notify","title":"Code Konami","body":"Bien joué, tu as trouvé le code secret !","iconUrl":null,"durationMs":5000},"delayMs":0}]'),
  ('Poisson d''avril', '', 1, 'once', 'date', '{"type":"date","month":4,"day":1,"time":null,"windowMin":60}', NULL, '[{"action":{"type":"splash","title":"Poisson d''avril !","text":"Ce portfolio est désormais entièrement écrit en COBOL. (Non.)","theme":"accent","durationMs":null},"delayMs":0}]'),
  ('Minuit', '', 1, 'once', 'date', '{"type":"date","month":null,"day":null,"time":"00:00","windowMin":15}', NULL, '[{"action":{"type":"notify","title":"Il est minuit","body":"Les meilleurs bugs se corrigent à cette heure-ci.","iconUrl":null,"durationMs":5000},"delayMs":0}]'),
  ('Ressane', '', 1, 'always', 'word', '{"type":"word","word":"ressane"}', 'seq:r e s s a n e', '[{"action":{"type":"rain","style":"emoji","emoji":["🎉","✨","🚀"],"durationMs":3000},"delayMs":0}]'),
  ('Logo', '', 1, 'always', 'clicks', '{"type":"clicks","targetId":"menubar:logo","count":5,"windowMs":3000}', NULL, '[{"action":{"type":"effect","effect":"rainbow","durationMs":3000},"delayMs":0}]'),
  ('10ᵉ visite', '', 1, 'once', 'visits', '{"type":"visits","count":10,"mode":"equals"}', NULL, '[{"action":{"type":"notify","title":"Merci !","body":"C''est ta 10ᵉ visite. Merci de revenir !","iconUrl":null,"durationMs":5000},"delayMs":0}]');
INSERT INTO easter_eggs (name, description, enabled, frequency, trigger_type, trigger_json, trigger_key, steps_json, created_at, updated_at)
SELECT e.name, e.description, e.enabled, e.frequency, e.trigger_type, e.trigger_json, e.trigger_key, e.steps_json,
       strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
  FROM v110_eggs AS e
 WHERE NOT EXISTS (SELECT 1 FROM easter_eggs)
   -- Séquence déjà prise par une commande Terminal (ex. konami resté avec un trigger modifié) : egg ignoré.
   AND NOT (e.trigger_key LIKE 'seq:%' AND EXISTS (
         SELECT 1 FROM terminal_commands t
          WHERE t.trigger_keys IS NOT NULL
            AND 'seq:' || (SELECT group_concat(k.value, ' ') FROM json_each(t.trigger_keys) AS k) = e.trigger_key));
DROP TABLE v110_eggs;

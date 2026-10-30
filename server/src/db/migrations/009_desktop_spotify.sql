-- v1.7 (API §6 bis) : disposition du bureau et app Spotify, stockées en JSON validé (défauts appliqués à la lecture).
ALTER TABLE site_settings ADD COLUMN desktop TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(desktop));
ALTER TABLE site_settings ADD COLUMN spotify TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(spotify));

-- v1.7 (API §6 quater) : `open-url.inSafari` rétabli. Les commandes par défaut github/linkedin (CONTENT §9)
-- s'ouvrent dans Safari interne ; les autres commandes existantes sans la clé restent à false (lecture).
UPDATE terminal_commands
   SET action = json_set(action, '$.inSafari', json('true'))
 WHERE name IN ('github', 'linkedin')
   AND json_extract(action, '$.type') = 'open-url'
   AND json_extract(action, '$.url') IN ('https://github.com/ressane-messioughi', 'https://linkedin.com/in/ressane-messioughi')
   AND json_type(action, '$.inSafari') IS NULL;

-- v1.6 révisée : `open-url.inSafari` retiré du contrat. Nettoie les actions déjà stockées (seed initial inclus),
-- au premier niveau et dans les étapes des séquences.

UPDATE terminal_commands
   SET action = json_remove(action, '$.inSafari')
 WHERE json_extract(action, '$.type') = 'open-url'
   AND json_type(action, '$.inSafari') IS NOT NULL;

UPDATE terminal_commands
   SET action = json_set(action, '$.steps', (
         SELECT json_group_array(json(CASE WHEN json_extract(s.value, '$.type') = 'open-url'
                                           THEN json_remove(s.value, '$.inSafari') ELSE s.value END))
           FROM json_each(terminal_commands.action, '$.steps') AS s))
 WHERE json_extract(action, '$.type') = 'sequence'
   AND EXISTS (SELECT 1 FROM json_each(terminal_commands.action, '$.steps') AS s
                WHERE json_type(s.value, '$.inSafari') IS NOT NULL);

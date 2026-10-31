-- v1.13 : la connexion admin passe de `con` (alias `login`) à `sudo root` (alias `su`, `login`).
-- `sudo` seul garde « Bien essayé 😉 ». Sans effet si `sudo root` existe déjà ou si `con` a été supprimée.
UPDATE terminal_commands SET name = 'sudo root', aliases = '["su","login"]'
WHERE name = 'con' AND NOT EXISTS (SELECT 1 FROM terminal_commands WHERE name = 'sudo root');

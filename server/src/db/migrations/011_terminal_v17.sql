-- v1.7 (API §6 quater, CONTENT §9 « Ajouts v1.7 ») : commandes Terminal v1.7 ajoutées UNE fois aux bases existantes.
-- Base neuve (table vide) : rien ici, le seed insère les 15 commandes. Commande ignorée si son nom ou un alias
-- est déjà pris (nom ou alias d'une commande existante). Contenu généré depuis TERMINAL_COMMANDS_V17 (db/seed.ts).

CREATE TEMP TABLE v17_seed (idx INTEGER, name TEXT, aliases TEXT, description TEXT, action TEXT);
INSERT INTO v17_seed (idx, name, aliases, description, action) VALUES
  (0, 'more info', '["infos"]', 'Toutes mes informations', '{"type":"print","lines":["{bold}Ressane Messioughi{/} · {cyan}Développeur Web Junior{/} · Lyon","","{yellow}Profil{/}","Développeur Web junior spécialisé dans l''écosystème JavaScript (React, Node.JS,","Express). Passionné par la conception d''interfaces modernes et d''API REST","performantes, je recherche une opportunité pour mettre à profit mes compétences","au sein d''une équipe agile.","","{yellow}Contact{/}","Formulaire : tape {green}contact{/}","","{yellow}Expérience{/}","{bold}Développeur Web{/} — La Plateforme, Lyon · 2025–2026","  BookFoot   Plateforme de réservation pour un club de football","  MediaTech  Médiathèque numérique (films, livres, jeux)","  MarsAi     Concours de court métrage pour la ville de Marseille","{bold}Freelance{/} — MR.WEB, Lyon · 2026","  Agence Web — site vitrine, SaaS, boutique e-commerce","","{yellow}Formation{/}","Titre RNCP niveau 5 Développeur Web & Web mobile — La Plateforme","Bac Professionnel Système Électronique et Numérique — Lycée Professionnel Jacques de Flesselles","","{yellow}Compétences{/}","{bold}Langages{/}  JavaScript · TypeScript · PHP · Python · HTML/CSS · SQL","{bold}Front{/}  React · Vue.JS · Tailwind","{bold}Back{/}  NodeJS · Express · Symfony · Spring boot · API REST · Socket","{bold}Données{/}  SQL · NoSQL","{bold}Tests{/}  Vitest · Jest","{bold}DevOps / Système{/}  Docker · CI/CD · Linux · CLI · Git/GitHub","{bold}IA{/}  LLM · Claude · Ollama","{bold}Méthodes & outils{/}  Agile · POO · Figma · Postman","","{yellow}Langues{/}","Français · Anglais","","{yellow}Liens{/}","GitHub    https://github.com/ressane-messioughi","LinkedIn  https://linkedin.com/in/ressane-messioughi","Site      https://ressane.fr"]}'),
  (1, 'games', '["jeux"]', 'Liste des jeux', '{"type":"print","lines":["{cyan}Jeux{/}","  {green}snake{/}   Snake","  {green}chess{/}   Échecs contre l''ordinateur","  {green}tetris{/}  Tetris"]}'),
  (2, 'snake', '[]', 'Jouer à Snake', '{"type":"open-app","appId":"snake"}'),
  (3, 'chess', '["echecs"]', 'Jouer aux échecs', '{"type":"open-app","appId":"chess"}'),
  (4, 'tetris', '[]', 'Jouer à Tetris', '{"type":"open-app","appId":"tetris"}'),
  (5, 'con', '["login"]', 'Connexion admin', '{"type":"system","op":"login"}'),
  (6, 'fullscreen', '["fs"]', 'Plein écran', '{"type":"system","op":"fullscreen"}');

CREATE TEMP TABLE v17_base AS
  SELECT COUNT(*) AS n, COALESCE(MAX(sort_order), -1) AS m FROM terminal_commands;

CREATE TEMP TABLE v17_taken AS
  SELECT name AS word FROM terminal_commands
  UNION SELECT a.value FROM terminal_commands, json_each(terminal_commands.aliases) AS a;

INSERT INTO terminal_commands (name, aliases, description, action, enabled, sort_order, created_at, updated_at)
SELECT s.name, s.aliases, s.description, s.action, 1, b.m + 1 + s.idx,
       strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
  FROM v17_seed AS s, v17_base AS b
 WHERE b.n > 0
   AND s.name NOT IN (SELECT word FROM v17_taken)
   AND NOT EXISTS (SELECT 1 FROM json_each(s.aliases) AS a WHERE a.value IN (SELECT word FROM v17_taken))
 ORDER BY s.idx;

DROP TABLE v17_seed;
DROP TABLE v17_base;
DROP TABLE v17_taken;

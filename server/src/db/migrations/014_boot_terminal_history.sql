-- v1.8 (API §6 bis) : démarrage façon MS-DOS, stocké en JSON (défauts, dont les lignes de CONTENT §10, appliqués à la lecture).
ALTER TABLE site_settings ADD COLUMN boot TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(boot));

-- v1.8 (API §6 octies) : historique des commandes Terminal. AUCUNE IP ni user-agent. Conservation 90 jours (purge applicative).
CREATE TABLE terminal_history (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  input      TEXT NOT NULL CHECK (length(input) BETWEEN 1 AND 200),
  resolved   TEXT CHECK (resolved IS NULL OR length(resolved) <= 64),
  session_id TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX terminal_history_created ON terminal_history (created_at);

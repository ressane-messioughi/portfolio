-- v1.11 (API §6 quattuordecies) : indices Fibonacci ; `value` libre (l'Admin propose F(idx)). Aucun indice par défaut (CONTENT §15).
CREATE TABLE hints (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  idx        INTEGER NOT NULL UNIQUE CHECK (idx BETWEEN 1 AND 30),
  value      INTEGER NOT NULL CHECK (value BETWEEN 0 AND 1000000000),
  text       TEXT    NOT NULL CHECK (length(text) BETWEEN 1 AND 200),
  location   TEXT    NOT NULL CHECK (location IN ('boot', 'desktop', 'dock', 'terminal', 'maps', 'earth', 'skull', 'wallpaper', 'about',
                                                  'cv', 'projects', 'blog', 'safari', 'spotlight', 'assistant', 'notes', 'music',
                                                  'quicktime', 'games')),
  published  INTEGER NOT NULL DEFAULT 0 CHECK (published IN (0, 1)),
  created_at TEXT    NOT NULL,
  updated_at TEXT    NOT NULL
);

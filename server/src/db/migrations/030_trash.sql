-- v1.12 (API §6 quindecies) : Corbeille = Finder (arbre de dossiers, textes et fichiers déjà uploadés).
-- Unicité du nom dans un dossier (insensible à la casse, Unicode) vérifiée par le service → 409 NAME_TAKEN.
CREATE TABLE trash_nodes (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  parent_id  INTEGER REFERENCES trash_nodes (id) ON DELETE CASCADE,
  kind       TEXT    NOT NULL CHECK (kind IN ('folder', 'text', 'file')),
  name       TEXT    NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
  content    TEXT    CHECK (content IS NULL OR length(content) <= 20000),
  file_url   TEXT    CHECK (file_url IS NULL OR length(file_url) <= 500),
  hidden     INTEGER NOT NULL DEFAULT 0 CHECK (hidden IN (0, 1)),
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT    NOT NULL,
  updated_at TEXT    NOT NULL
);
CREATE INDEX trash_nodes_parent ON trash_nodes (parent_id, sort_order, id);

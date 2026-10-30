-- v1.12 (API §6 quindecies) : pages libres en blocs (`#/page/<slug>`).
CREATE TABLE pages (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  slug         TEXT    NOT NULL UNIQUE,
  title        TEXT    NOT NULL CHECK (length(title) BETWEEN 1 AND 200),
  description  TEXT    CHECK (description IS NULL OR length(description) <= 300),
  cover_image  TEXT,
  blocks       TEXT    NOT NULL DEFAULT '[]' CHECK (json_valid(blocks) AND json_type(blocks) = 'array'),
  status       TEXT    NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
  show_in_dock INTEGER NOT NULL DEFAULT 0 CHECK (show_in_dock IN (0, 1)),
  icon         TEXT,
  published_at TEXT,
  created_at   TEXT    NOT NULL,
  updated_at   TEXT    NOT NULL
);
CREATE INDEX pages_listing ON pages (status, published_at, created_at);

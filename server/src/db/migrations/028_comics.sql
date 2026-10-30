-- v1.12 (API §6 quindecies) : Livre — albums de bandes dessinées (planches/cases/bulles en JSON validé par zod).
CREATE TABLE comics (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  slug              TEXT    NOT NULL UNIQUE,
  title             TEXT    NOT NULL CHECK (length(title) BETWEEN 1 AND 200),
  description       TEXT    CHECK (description IS NULL OR length(description) <= 1000),
  cover_url         TEXT,
  status            TEXT    NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
  reading_direction TEXT    NOT NULL DEFAULT 'ltr' CHECK (reading_direction IN ('ltr', 'rtl')),
  pages             TEXT    NOT NULL DEFAULT '[]' CHECK (json_valid(pages) AND json_type(pages) = 'array'),
  sort_order        INTEGER NOT NULL DEFAULT 0,
  published_at      TEXT,
  created_at        TEXT    NOT NULL,
  updated_at        TEXT    NOT NULL
);
CREATE INDEX comics_order ON comics (sort_order, id);

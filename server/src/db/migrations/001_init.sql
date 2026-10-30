-- Schéma initial : projets, articles, messages de contact, prospects.
-- Les tableaux (highlights, stack, gallery, tags) sont stockés en JSON texte.
-- Les dates-heures sont des chaînes ISO 8601 UTC ; les dates seules "YYYY-MM-DD".

CREATE TABLE projects (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  slug        TEXT    NOT NULL UNIQUE,
  title       TEXT    NOT NULL,
  year        INTEGER,
  tagline     TEXT    NOT NULL DEFAULT '',
  description TEXT    NOT NULL DEFAULT '',
  highlights  TEXT    NOT NULL DEFAULT '[]',
  stack       TEXT    NOT NULL DEFAULT '[]',
  cover_image TEXT,
  gallery     TEXT    NOT NULL DEFAULT '[]',
  demo_url    TEXT,
  repo_url    TEXT,
  featured    INTEGER NOT NULL DEFAULT 0 CHECK (featured IN (0, 1)),
  published   INTEGER NOT NULL DEFAULT 1 CHECK (published IN (0, 1)),
  sort_order  INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT    NOT NULL,
  updated_at  TEXT    NOT NULL
);
CREATE INDEX idx_projects_order ON projects (sort_order, id);

CREATE TABLE posts (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  slug         TEXT    NOT NULL UNIQUE,
  title        TEXT    NOT NULL,
  excerpt      TEXT    NOT NULL DEFAULT '',
  content      TEXT    NOT NULL,
  cover_image  TEXT,
  tags         TEXT    NOT NULL DEFAULT '[]',
  status       TEXT    NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
  published_at TEXT,
  created_at   TEXT    NOT NULL,
  updated_at   TEXT    NOT NULL
);
CREATE INDEX idx_posts_listing ON posts (status, published_at, created_at);

CREATE TABLE contact_messages (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  name       TEXT,
  email      TEXT    NOT NULL,
  subject    TEXT    NOT NULL,
  message    TEXT    NOT NULL,
  delivered  INTEGER NOT NULL DEFAULT 0 CHECK (delivered IN (0, 1)),
  read       INTEGER NOT NULL DEFAULT 0 CHECK (read IN (0, 1)),
  created_at TEXT    NOT NULL
);
CREATE INDEX idx_contact_created ON contact_messages (created_at);

CREATE TABLE prospects (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  name              TEXT    NOT NULL,
  company           TEXT,
  email             TEXT,
  phone             TEXT,
  website           TEXT,
  source            TEXT    NOT NULL DEFAULT 'other'
                    CHECK (source IN ('linkedin', 'email', 'phone', 'referral', 'website', 'contact_form', 'event', 'other')),
  status            TEXT    NOT NULL DEFAULT 'new'
                    CHECK (status IN ('new', 'contacted', 'meeting', 'proposal', 'won', 'lost')),
  estimated_value   REAL    CHECK (estimated_value IS NULL OR estimated_value >= 0),
  notes             TEXT    NOT NULL DEFAULT '',
  next_follow_up    TEXT,
  last_contacted_at TEXT,
  created_at        TEXT    NOT NULL,
  updated_at        TEXT    NOT NULL
);
CREATE INDEX idx_prospects_status ON prospects (status);
CREATE INDEX idx_prospects_follow_up ON prospects (next_follow_up);

-- Métadonnées applicatives (ex. date du seed initial automatique).
CREATE TABLE app_meta (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

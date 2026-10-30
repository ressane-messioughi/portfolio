-- v1.11 (API §6 quattuordecies) : recommandations déposées depuis l'app Notes, modérées dans l'Admin.
-- `email` : jamais publié ; effacé à l'approbation si `eraseEmailOnApproval`. `rejected` purgées après le délai réglé.
CREATE TABLE recommendations (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  name         TEXT    NOT NULL CHECK (length(name) BETWEEN 2 AND 80),
  role         TEXT    NOT NULL CHECK (length(role) BETWEEN 2 AND 120),
  relation     TEXT    NOT NULL CHECK (relation IN ('colleague', 'manager', 'client', 'trainer', 'other')),
  text         TEXT    NOT NULL CHECK (length(text) BETWEEN 50 AND 2000),
  linkedin_url TEXT    CHECK (linkedin_url IS NULL OR length(linkedin_url) <= 300),
  email        TEXT    CHECK (email IS NULL OR length(email) <= 254),
  status       TEXT    NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  featured     INTEGER NOT NULL DEFAULT 0 CHECK (featured IN (0, 1)),
  sort_order   INTEGER NOT NULL DEFAULT 0,
  created_at   TEXT    NOT NULL,
  updated_at   TEXT    NOT NULL,
  approved_at  TEXT,
  rejected_at  TEXT
);
CREATE INDEX recommendations_status ON recommendations (status, featured, sort_order);
CREATE INDEX recommendations_rejected ON recommendations (rejected_at) WHERE status = 'rejected';

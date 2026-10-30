-- v1.11 (API §6 quattuordecies) : repères de l'app Plans. Coordonnées saisies conservées ; arrondi public au service.
CREATE TABLE places (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  title       TEXT    NOT NULL CHECK (length(title) BETWEEN 1 AND 80),
  category    TEXT    NOT NULL CHECK (category IN ('home', 'work', 'experience', 'education', 'other')),
  icon        TEXT    NOT NULL CHECK (length(icon) BETWEEN 1 AND 40),
  color       TEXT    NOT NULL CHECK (length(color) = 7),
  description TEXT    NOT NULL DEFAULT '' CHECK (length(description) <= 2000),
  url         TEXT,
  image_url   TEXT,
  published   INTEGER NOT NULL DEFAULT 0 CHECK (published IN (0, 1)),
  lat         REAL    NOT NULL CHECK (lat BETWEEN -90 AND 90),
  lng         REAL    NOT NULL CHECK (lng BETWEEN -180 AND 180),
  precision   TEXT    NOT NULL CHECK (precision IN ('exact', 'street', 'city', 'region')),
  sort_order  INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT    NOT NULL,
  updated_at  TEXT    NOT NULL
);
CREATE INDEX places_order ON places (sort_order, id);

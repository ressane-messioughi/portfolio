-- v1.7 (API §6 sexies) : bibliothèque vidéo de l'app QuickTime Player.
CREATE TABLE videos (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  title       TEXT    NOT NULL,
  url         TEXT    NOT NULL,
  poster_url  TEXT,
  published   INTEGER NOT NULL DEFAULT 1 CHECK (published IN (0, 1)),
  sort_order  INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT    NOT NULL,
  updated_at  TEXT    NOT NULL
);

CREATE INDEX videos_order ON videos (sort_order, id);

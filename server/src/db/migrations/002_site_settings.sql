-- Réglages d'apparence (API v1.3 §6 bis) : une seule ligne (id = 1).
-- La ligne par défaut est créée ici, donc aussi sur une base déjà seedée.

CREATE TABLE site_settings (
  id                  INTEGER PRIMARY KEY CHECK (id = 1),
  wallpaper_mode      TEXT    NOT NULL DEFAULT 'three' CHECK (wallpaper_mode IN ('three', 'image')),
  wallpaper_image_url TEXT,
  avatar_url          TEXT,
  updated_at          TEXT    NOT NULL
);

INSERT INTO site_settings (id, wallpaper_mode, wallpaper_image_url, avatar_url, updated_at)
VALUES (1, 'three', NULL, NULL, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));

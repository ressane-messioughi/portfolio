-- Bureau configurable (API v1.5 §6 bis).
-- Colonnes pour le fond d'écran (champs plats) ; un JSON validé (zod + json_valid) par objet imbriqué :
-- fusion partielle naturelle et nouveaux sous-champs/widgets sans migration (défauts appliqués à la lecture).
-- SQLite ne sait pas modifier un CHECK : reconstruction de la table. Réglages existants conservés, 'three' → 'scene'.

CREATE TABLE site_settings_v15 (
  id                  INTEGER PRIMARY KEY CHECK (id = 1),
  wallpaper_mode      TEXT    NOT NULL DEFAULT 'scene' CHECK (wallpaper_mode IN ('scene', 'image')),
  wallpaper_scene     TEXT    NOT NULL DEFAULT 'city-night',
  wallpaper_image_url TEXT,
  avatar_url          TEXT,
  photo_widget        TEXT    NOT NULL DEFAULT '{}' CHECK (json_valid(photo_widget)),
  headline            TEXT    NOT NULL DEFAULT '{}' CHECK (json_valid(headline)),
  widgets             TEXT    NOT NULL DEFAULT '{}' CHECK (json_valid(widgets)),
  updated_at          TEXT    NOT NULL
);

INSERT INTO site_settings_v15 (id, wallpaper_mode, wallpaper_image_url, avatar_url, updated_at)
SELECT id,
       CASE WHEN wallpaper_mode = 'image' THEN 'image' ELSE 'scene' END,
       wallpaper_image_url, avatar_url, updated_at
FROM site_settings;

DROP TABLE site_settings;
ALTER TABLE site_settings_v15 RENAME TO site_settings;

INSERT OR IGNORE INTO site_settings (id, updated_at) VALUES (1, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));

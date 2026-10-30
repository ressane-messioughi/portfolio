-- Réglages v1.6 (API §6 bis) : fond vidéo (mode 'video', URL + poster) et CV (cv_url non nullable).
-- headline.backdrop vit dans le JSON `headline` (défaut appliqué à la lecture, pas de colonne).
-- SQLite ne sait pas modifier un CHECK : reconstruction de la table, réglages existants conservés.

CREATE TABLE site_settings_v16 (
  id                         INTEGER PRIMARY KEY CHECK (id = 1),
  wallpaper_mode             TEXT    NOT NULL DEFAULT 'scene' CHECK (wallpaper_mode IN ('scene', 'image', 'video')),
  wallpaper_scene            TEXT    NOT NULL DEFAULT 'city-night',
  wallpaper_image_url        TEXT,
  wallpaper_video_url        TEXT,
  wallpaper_video_poster_url TEXT,
  avatar_url                 TEXT,
  cv_url                     TEXT    NOT NULL DEFAULT '/assets/CV-MESSIOUGHI-RESSANE.pdf',
  photo_widget               TEXT    NOT NULL DEFAULT '{}' CHECK (json_valid(photo_widget)),
  headline                   TEXT    NOT NULL DEFAULT '{}' CHECK (json_valid(headline)),
  widgets                    TEXT    NOT NULL DEFAULT '{}' CHECK (json_valid(widgets)),
  updated_at                 TEXT    NOT NULL
);

INSERT INTO site_settings_v16 (id, wallpaper_mode, wallpaper_scene, wallpaper_image_url, avatar_url,
                               photo_widget, headline, widgets, updated_at)
SELECT id, wallpaper_mode, wallpaper_scene, wallpaper_image_url, avatar_url,
       photo_widget, headline, widgets, updated_at
FROM site_settings;

DROP TABLE site_settings;
ALTER TABLE site_settings_v16 RENAME TO site_settings;

INSERT OR IGNORE INTO site_settings (id, updated_at) VALUES (1, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));

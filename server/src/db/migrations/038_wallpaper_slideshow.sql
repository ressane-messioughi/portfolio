-- v1.13 : fond d'écran en diaporama (images, intervalle, proposé au visiteur dans le Centre de contrôle).
ALTER TABLE site_settings ADD COLUMN wallpaper_slideshow TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(wallpaper_slideshow));

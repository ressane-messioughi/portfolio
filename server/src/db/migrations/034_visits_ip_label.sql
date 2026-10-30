-- v1.13 — Admin > Visites : IP, localisation approximative (DB-IP) et nom donné par l'admin à chaque visite.
-- Décision de l'utilisateur : traçabilité complète, signalée dans la notice (pas d'opposition).
ALTER TABLE visits ADD COLUMN ip TEXT CHECK (ip IS NULL OR length(ip) <= 64);
ALTER TABLE visits ADD COLUMN geo_city TEXT;
ALTER TABLE visits ADD COLUMN geo_region TEXT;
ALTER TABLE visits ADD COLUMN geo_country TEXT;
ALTER TABLE visits ADD COLUMN geo_lat REAL;
ALTER TABLE visits ADD COLUMN geo_lon REAL;
ALTER TABLE visits ADD COLUMN label TEXT CHECK (label IS NULL OR length(label) <= 80);

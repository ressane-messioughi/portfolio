-- v1.9 (API §6 bis) : page LinkedIn de Safari, stockée en JSON. '{}' = défauts de CONTENT §12, appliqués à la lecture
-- champ par champ (comme `boot`) ; un champ réglé par l'admin est conservé tel quel.
ALTER TABLE site_settings ADD COLUMN linkedin TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(linkedin));

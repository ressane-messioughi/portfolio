-- v1.13 : note en étoiles (1 à 5) donnée par l'auteur de la recommandation ; null pour les anciennes.
ALTER TABLE recommendations ADD COLUMN rating INTEGER CHECK (rating IS NULL OR rating BETWEEN 1 AND 5);

-- v1.13 : contenu riche en blocs pour les projets (même éditeur que le Blog, ex-app Pages). null = description seule.
ALTER TABLE projects ADD COLUMN blocks TEXT CHECK (blocks IS NULL OR (json_valid(blocks) AND json_type(blocks) = 'array'));

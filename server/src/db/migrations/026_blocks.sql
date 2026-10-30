-- v1.12 (API §6 quindecies) : articles en blocs. Articles existants : format 'markdown', aucune migration de contenu.
ALTER TABLE posts ADD COLUMN format TEXT NOT NULL DEFAULT 'markdown' CHECK (format IN ('markdown', 'blocks'));
ALTER TABLE posts ADD COLUMN blocks TEXT CHECK (blocks IS NULL OR (json_valid(blocks) AND json_type(blocks) = 'array'));

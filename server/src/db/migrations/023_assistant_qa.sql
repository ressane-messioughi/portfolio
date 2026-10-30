-- v1.11 (API §6 quattuordecies) : Q&R de l'assistant « Ressane Code » (aucun LLM). Seed CONTENT §15, généré depuis ASSISTANT_QA (db/seed.ts).
CREATE TABLE assistant_qa (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  question   TEXT    NOT NULL CHECK (length(question) BETWEEN 1 AND 200),
  variants   TEXT    NOT NULL DEFAULT '[]' CHECK (json_valid(variants) AND json_type(variants) = 'array'),
  answer     TEXT    NOT NULL CHECK (length(answer) BETWEEN 1 AND 5000),
  tags       TEXT    NOT NULL DEFAULT '[]' CHECK (json_valid(tags) AND json_type(tags) = 'array'),
  published  INTEGER NOT NULL DEFAULT 1 CHECK (published IN (0, 1)),
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT    NOT NULL,
  updated_at TEXT    NOT NULL
);
CREATE INDEX assistant_qa_order ON assistant_qa (sort_order, id);

INSERT INTO assistant_qa (sort_order, question, variants, answer, tags, published, created_at, updated_at)
SELECT v.column1, v.column2, v.column3, v.column4, v.column5, 1, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
  FROM (VALUES
  (0, 'Qui es-tu ?', '["Présente-toi","Qui est Ressane ?","À propos"]', '**Ressane Messioughi**, développeur web junior basé à Lyon (React · Node.js · Express).

Je conçois des applications web de bout en bout : interfaces React rapides et soignées, API Node.js sécurisées, bases de données solides. De l''idée jusqu''à la mise en production sur serveur, je livre des solutions fiables, maintenables et pensées pour vos utilisateurs. En entreprise comme en freelance, une même exigence : du code propre, des délais tenus et des résultats concrets.', '["profil"]'),
  (1, 'Quelles sont tes compétences ?', '["Tes technologies ?","Quelle est ta stack ?","Que sais-tu faire ?"]', '- **Langages** : JavaScript, TypeScript, PHP, Python, HTML/CSS, SQL
- **Front** : React, Vue.JS, Tailwind
- **Back** : NodeJS, Express, Symfony, Spring boot, API REST, Socket
- **Données** : SQL, NoSQL
- **Tests** : Vitest, Jest
- **DevOps / Système** : Docker, CI/CD, Linux, CLI, Git/GitHub
- **IA** : LLM, Ollama
- **Méthodes & outils** : Agile, POO, Figma, Postman', '["competences"]'),
  (2, 'Quels projets as-tu réalisés ?', '["Tes projets ?","Montre-moi tes réalisations"]', '- **Portfolio V2** : portfolio dynamique avec administration complète.
- **Ce portfolio « macOS »** : un bureau macOS dans le navigateur.
- **Devproject** : plateforme de gestion de projet collaboratif pour développeur informatique.
- **ATSme** : plateforme de création de CV au format ATS avec analyse et comparaison.

Ouvre l''app **Projets** pour les détails.', '["projets"]'),
  (3, 'Où trouver ton CV ?', '["Ton CV ?","Télécharger le CV"]', 'Ouvre l''app **CV**, utilise le bouton « Télécharger le CV (PDF) », ou tape `cv download` dans le Terminal.', '["cv"]'),
  (4, 'Comment te contacter ?', '["Contact","Comment t''écrire ?"]', 'Écris-moi depuis l''app **Contact**, ou discute en direct dans **Messages**. LinkedIn : [ressane-messioughi](https://linkedin.com/in/ressane-messioughi).', '["contact"]'),
  (5, 'Comment ce portfolio est-il fait ?', '["Avec quoi est fait ce site ?","Quelle techno pour ce portfolio ?"]', 'React, Vite et TypeScript côté client ; Express et SQLite côté serveur ; three.js pour les fonds 3D et MapLibre pour les cartes.', '["portfolio"]')
) AS v;

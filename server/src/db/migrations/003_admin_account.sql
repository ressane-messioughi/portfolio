-- Compte administrateur en base (API v1.4 §2) : une seule ligne (id = 1).
-- La ligne n'est PAS créée ici (le SQL ne voit pas l'environnement) : elle est amorcée
-- au démarrage depuis ADMIN_EMAIL + ADMIN_PASSWORD_HASH / ADMIN_PASSWORD (services/admin.service.ts).

CREATE TABLE admin_account (
  id            INTEGER PRIMARY KEY CHECK (id = 1),
  email         TEXT    NOT NULL,
  password_hash TEXT    NOT NULL,
  token_version INTEGER NOT NULL DEFAULT 0,
  updated_at    TEXT    NOT NULL
);

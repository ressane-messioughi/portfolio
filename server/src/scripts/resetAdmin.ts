import { ConfigError, loadConfigFromProcessEnv } from "../config/env.js";
import { openDb } from "../db/connection.js";
import { migrate } from "../db/migrate.js";
import { createAdminService } from "../services/admin.service.js";

/**
 * Récupération du compte admin (API v1.4 §Authentification) : réécrit la ligne `admin_account`
 * depuis ADMIN_EMAIL + ADMIN_PASSWORD_HASH / ADMIN_PASSWORD du `.env` et invalide toutes les sessions.
 */
try {
  const config = loadConfigFromProcessEnv();
  const db = openDb(config.databasePath);
  migrate(db);
  const account = await createAdminService(db, config.auth).resetFromConfig(config.admin);
  db.close();
  process.stdout.write(
    `Compte admin réinitialisé : ${account.email} (${config.databasePath}).\nToutes les sessions existantes sont invalidées.\n`,
  );
} catch (err) {
  if (err instanceof ConfigError) {
    process.stderr.write(`Configuration invalide :\n${err.issues.map((i) => `  - ${i}`).join("\n")}\n`);
    process.exit(1);
  }
  throw err;
}

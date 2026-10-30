import { ConfigError, loadConfigFromProcessEnv } from "../config/env.js";
import { openDb } from "../db/connection.js";
import { migrate } from "../db/migrate.js";
import { seed } from "../db/seed.js";

try {
  const config = loadConfigFromProcessEnv();
  const db = openDb(config.databasePath);
  migrate(db);
  await seed(db, { demo: config.nodeEnv !== "production", timezone: config.timezone });
  db.close();
  process.stdout.write(`Seed terminé (${config.databasePath}).\n`);
} catch (err) {
  if (err instanceof ConfigError) {
    process.stderr.write(`Configuration invalide :\n${err.issues.map((i) => `  - ${i}`).join("\n")}\n`);
    process.exit(1);
  }
  throw err;
}

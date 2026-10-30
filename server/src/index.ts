import path from "node:path";
import dotenv from "dotenv";
import { createApp } from "./app.js";
import { ConfigError, loadConfig, type Config } from "./config/env.js";
import { openDb } from "./db/connection.js";
import { migrate } from "./db/migrate.js";
import { autoSeed } from "./db/seed.js";
import { createLogger } from "./utils/logger.js";
import { PROJECT_ROOT } from "./utils/paths.js";

dotenv.config({ path: path.join(PROJECT_ROOT, ".env"), quiet: true });

let config: Config;
try {
  config = loadConfig(process.env);
} catch (err) {
  if (err instanceof ConfigError) {
    process.stderr.write(`\nConfiguration invalide :\n${err.issues.map((i) => `  - ${i}`).join("\n")}\n\n`);
    process.stderr.write("Voir .env.example à la racine du projet.\n");
    process.exit(1);
  }
  throw err;
}

const logger = createLogger(config);
const db = openDb(config.databasePath);
migrate(db);
await autoSeed(db, { demo: config.nodeEnv !== "production", timezone: config.timezone, logger });

const app = createApp({ config, db, logger });
const server = app.listen(config.port, config.host, () => {
  logger.info(`API prête sur http://${config.host.includes(":") ? `[${config.host}]` : config.host}:${config.port} (${config.nodeEnv})`);
});

let shuttingDown = false;
function shutdown(signal: string): void {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info(`${signal} reçu, arrêt en cours…`);
  const forceExit = setTimeout(() => {
    logger.error("arrêt forcé après 10 s");
    process.exit(1);
  }, 10_000);
  forceExit.unref();
  server.close((err) => {
    db.close();
    if (err) {
      logger.error({ err }, "erreur à la fermeture du serveur");
      process.exit(1);
    }
    process.exit(0);
  });
  server.closeIdleConnections();
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));

/**
 * API e2e (port E2E_API_PORT, base et uploads temporaires) : identique à server/src/index.ts, mais avec des
 * limites de débit relâchées. Toutes les requêtes e2e viennent de localhost : avec les limites de production
 * (global 300 / 15 min, chatStart 3 / 30 min…), la suite complète se bloquerait elle-même en 429.
 * Les limiteurs eux-mêmes sont testés dans tests/api (valeurs réduites injectées).
 */
import { createApp } from "../../server/src/app.js";
import { loadConfig } from "../../server/src/config/env.js";
import { openDb } from "../../server/src/db/connection.js";
import { migrate } from "../../server/src/db/migrate.js";
import { autoSeed } from "../../server/src/db/seed.js";
import { createLogger } from "../../server/src/utils/logger.js";

const config = loadConfig(process.env);
const LOOSE = { windowMs: 60_000, max: 100_000 };
config.rateLimits = Object.fromEntries(Object.keys(config.rateLimits).map((k) => [k, LOOSE])) as typeof config.rateLimits;

const logger = createLogger(config);
const db = openDb(config.databasePath);
migrate(db);
await autoSeed(db, { demo: true, timezone: config.timezone, logger });

const app = createApp({ config, db, logger });
const server = app.listen(config.port);

const stop = () => server.close(() => {
  db.close();
  process.exit(0);
});
process.on("SIGTERM", stop);
process.on("SIGINT", stop);

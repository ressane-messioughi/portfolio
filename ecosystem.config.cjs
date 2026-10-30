/**
 * PM2 — production sans Docker (guide : docs/DEPLOY-PM2.md).
 *
 *   pm2 start ecosystem.config.cjs && pm2 save
 *
 * - 1 seule instance en mode fork : SQLite (better-sqlite3) n'accepte qu'un écrivain ; jamais de mode cluster.
 * - Le serveur ne lit que `.env` à la racine ; en production, la configuration vient de `.env.production`,
 *   lu ici avec dotenv (pas d'interpolation des « $ » : le hash bcrypt entre apostrophes simples reste intact)
 *   puis transmis au processus. Après toute modification de `.env.production` :
 *   pm2 reload ecosystem.config.cjs --update-env && pm2 save
 */
const fs = require("node:fs");
const path = require("node:path");
const dotenv = require("dotenv");

const ROOT = __dirname;
const ENV_FILE = path.join(ROOT, ".env.production");

if (!fs.existsSync(ENV_FILE)) {
  throw new Error(`Fichier introuvable : ${ENV_FILE} (voir docs/DEPLOY-PM2.md, étape 4).`);
}
const fileEnv = dotenv.parse(fs.readFileSync(ENV_FILE));

module.exports = {
  apps: [
    {
      name: "ressane-portfolio",
      cwd: ROOT,
      script: "server/dist/index.js",
      exec_mode: "fork",
      instances: 1,
      autorestart: true,
      max_memory_restart: "700M", // sharp sur une image de 40 Mpx
      kill_timeout: 12000, // le serveur s'arrête proprement en 10 s au plus (SIGTERM)
      min_uptime: "10s",
      max_restarts: 10,
      restart_delay: 2000,
      time: true,
      merge_logs: true,
      out_file: path.join(process.env.HOME || ROOT, ".pm2/logs/ressane-out.log"),
      error_file: path.join(process.env.HOME || ROOT, ".pm2/logs/ressane-error.log"),
      env: {
        ...fileEnv,
        NODE_ENV: "production",
        HOST: "127.0.0.1", // écoute locale seulement : Nginx seul y accède
        SERVE_CLIENT: "true",
      },
    },
  ],
};

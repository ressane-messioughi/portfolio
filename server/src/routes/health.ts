import fs from "node:fs";
import path from "node:path";
import { Router } from "express";
import type { Db } from "../db/connection.js";
import type { Mailer } from "../services/mailer.js";
import { SERVER_ROOT } from "../utils/paths.js";

const { version } = JSON.parse(fs.readFileSync(path.join(SERVER_ROOT, "package.json"), "utf8")) as { version: string };
const startedAt = Date.now();

export function healthRouter(deps: { db: Db; mailer: Mailer }): Router {
  const router = Router();

  router.get("/", (_req, res) => {
    let dbOk = true;
    try {
      deps.db.prepare("SELECT 1").get();
    } catch {
      dbOk = false;
    }
    res.status(dbOk ? 200 : 503).json({
      status: dbOk ? "ok" : "error",
      version,
      uptime: Math.floor((Date.now() - startedAt) / 1000),
      timestamp: new Date().toISOString(),
      db: dbOk ? "ok" : "error",
      mail: deps.mailer.enabled ? "enabled" : "disabled",
    });
  });

  return router;
}

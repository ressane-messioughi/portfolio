import { pino, type Logger } from "pino";
import type { Config } from "../config/env.js";

export type { Logger };

/** Filet de sécurité : en-têtes sensibles masqués quel que soit l'objet journalisé. */
const REDACT = {
  paths: [
    "req.headers.authorization",
    'req.headers["x-chat-token"]',
    "req.headers.cookie",
    'res.headers["set-cookie"]',
    "headers.authorization",
    'headers["x-chat-token"]',
    "headers.cookie",
    'headers["set-cookie"]',
    "*.password",
    "*.currentPassword",
    "*.newPassword",
    "req.body",
  ],
  censor: "[masqué]",
};

export function createLogger(config: Pick<Config, "nodeEnv">): Logger {
  if (config.nodeEnv === "test") return pino({ level: "silent" });
  if (config.nodeEnv === "development") {
    return pino({
      level: "debug",
      redact: REDACT,
      transport: { target: "pino-pretty", options: { colorize: true, translateTime: "SYS:HH:MM:ss" } },
    });
  }
  return pino({ level: "info", redact: REDACT });
}

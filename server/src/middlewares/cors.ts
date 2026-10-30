import cors from "cors";
import type { RequestHandler } from "express";
import type { Config } from "../config/env.js";

export function corsMiddleware(config: Pick<Config, "corsOrigins">): RequestHandler {
  return cors({
    origin: config.corsOrigins,
    methods: ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "X-Chat-Token"],
    exposedHeaders: ["RateLimit", "RateLimit-Policy", "Retry-After"],
    credentials: false,
    maxAge: 600,
  });
}

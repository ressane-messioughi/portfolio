import type { RequestHandler, Request } from "express";
import jwt from "jsonwebtoken";
import type { Config } from "../config/env.js";
import type { AdminAccount, AdminService } from "../services/admin.service.js";
import { HttpError } from "../utils/HttpError.js";

export type AdminIdentity = { email: string; role: "admin"; expiresAt: string };

type AdminTokenPayload = jwt.JwtPayload & { sub: string; role: "admin"; tv?: unknown; exp: number };

/** JWT HS256 : `sub` = e-mail du compte, `tv` = token_version (API v1.4 §Authentification). */
export function signAdminToken(
  config: Pick<Config, "jwtSecret" | "jwtExpiresIn">,
  account: Pick<AdminAccount, "email" | "tokenVersion">,
): { token: string; expiresAt: string } {
  const token = jwt.sign({ role: "admin", tv: account.tokenVersion }, config.jwtSecret, {
    algorithm: "HS256",
    subject: account.email,
    expiresIn: config.jwtExpiresIn as jwt.SignOptions["expiresIn"],
  });
  const decoded = jwt.decode(token) as AdminTokenPayload;
  return { token, expiresAt: new Date(decoded.exp * 1000).toISOString() };
}

function readBearer(req: Request): string | null {
  const header = req.get("authorization");
  if (!header) return null;
  const match = /^Bearer\s+(\S+)\s*$/i.exec(header);
  return match?.[1] ?? null;
}

function verify(config: Config, admin: AdminService, token: string): AdminIdentity | null {
  try {
    const payload = jwt.verify(token, config.jwtSecret, { algorithms: ["HS256"] });
    if (typeof payload === "string") return null;
    const { sub, role, tv, exp } = payload as Partial<AdminTokenPayload>;
    if (role !== "admin" || typeof sub !== "string" || typeof exp !== "number") return null;
    // v1.4.1 : jeton sans `tv` (émis avant v1.4) = `tv` 0 ; périmé dès le premier changement de mot de passe / e-mail.
    const tokenVersion = tv === undefined ? 0 : tv;
    if (typeof tokenVersion !== "number" || !Number.isInteger(tokenVersion)) return null;
    const account = admin.find();
    if (!account) return null;
    if (sub.toLowerCase() !== account.email || tokenVersion !== account.tokenVersion) return null;
    return { email: account.email, role: "admin", expiresAt: new Date(exp * 1000).toISOString() };
  } catch {
    return null;
  }
}

export function createAuthMiddlewares(
  config: Config,
  admin: AdminService,
): { requireAdmin: RequestHandler; optionalAuth: RequestHandler } {
  const requireAdmin: RequestHandler = (req, _res, next) => {
    const token = readBearer(req);
    const identity = token ? verify(config, admin, token) : null;
    if (!identity) {
      throw new HttpError(
        401,
        "UNAUTHORIZED",
        token ? "Session expirée ou jeton invalide. Reconnectez-vous." : "Authentification requise.",
      );
    }
    req.admin = identity;
    next();
  };

  // Jeton invalide ou expiré : ignoré (appelant traité comme anonyme).
  const optionalAuth: RequestHandler = (req, _res, next) => {
    const token = readBearer(req);
    const identity = token ? verify(config, admin, token) : null;
    if (identity) req.admin = identity;
    next();
  };

  return { requireAdmin, optionalAuth };
}

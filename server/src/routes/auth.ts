import { Router, type RequestHandler } from "express";
import type { Config } from "../config/env.js";
import { signAdminToken } from "../middlewares/auth.js";
import { validate } from "../middlewares/validate.js";
import { changeAccountBody, changePasswordBody, type ChangeAccountBody, type ChangePasswordBody } from "../schemas/account.js";
import { loginBody, type LoginBody } from "../schemas/auth.js";
import type { AdminService } from "../services/admin.service.js";
import { HttpError } from "../utils/HttpError.js";

export function authRouter(deps: {
  config: Config;
  admin: AdminService;
  requireAdmin: RequestHandler;
  loginLimiter: RequestHandler;
  accountLimiter: RequestHandler;
}): Router {
  const { config, admin, requireAdmin, accountLimiter } = deps;
  const router = Router();

  router.post("/login", deps.loginLimiter, validate({ body: loginBody }), async (req, res) => {
    const body = req.body as LoginBody;
    const account = await admin.verifyCredentials(body.email, body.password);
    if (!account) {
      throw new HttpError(401, "INVALID_CREDENTIALS", "Identifiants incorrects.");
    }
    res.json(signAdminToken(config, account));
  });

  // v1.9 (audit S-03) : révoque tous les jetons admin (compte unique).
  router.post("/logout", requireAdmin, (_req, res) => {
    admin.revokeTokens();
    res.status(204).end();
  });

  router.get("/me", requireAdmin, (req, res) => {
    const identity = req.admin!;
    res.json({ authenticated: true, email: identity.email, role: identity.role, expiresAt: identity.expiresAt });
  });

  // v1.4 : un mauvais mot de passe actuel renvoie 400 (pas 401, qui déconnecterait le client).
  router.patch("/password", accountLimiter, requireAdmin, validate({ body: changePasswordBody }), async (req, res) => {
    const body = req.body as ChangePasswordBody;
    const account = await admin.changePassword(body.currentPassword, body.newPassword);
    res.json({ ...signAdminToken(config, account), email: account.email });
  });

  router.patch("/account", accountLimiter, requireAdmin, validate({ body: changeAccountBody }), async (req, res) => {
    const body = req.body as ChangeAccountBody;
    const account = await admin.changeEmail(body.email, body.currentPassword);
    res.json({ ...signAdminToken(config, account), email: account.email });
  });

  return router;
}

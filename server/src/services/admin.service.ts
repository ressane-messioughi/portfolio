import { createHash, timingSafeEqual } from "node:crypto";
import bcrypt from "bcryptjs";
import type { Config } from "../config/env.js";
import type { Db } from "../db/connection.js";
import { validationError } from "../utils/HttpError.js";

export type AdminAccount = {
  email: string;
  passwordHash: string;
  tokenVersion: number;
  updatedAt: string;
};

type AccountRow = { email: string; password_hash: string; token_version: number; updated_at: string };

const toAccount = (row: AccountRow): AdminAccount => ({
  email: row.email,
  passwordHash: row.password_hash,
  tokenVersion: row.token_version,
  updatedAt: row.updated_at,
});

export const WRONG_CURRENT_PASSWORD = "Mot de passe actuel incorrect.";
export const SAME_PASSWORD = "Le nouveau mot de passe doit être différent de l'actuel.";
export const SAME_EMAIL = "Le nouvel e-mail est identique à l'actuel.";

const sha256 = (value: string): Buffer => createHash("sha256").update(value, "utf8").digest();

/**
 * Hash bcrypt d'un mot de passe en clair fourni par l'env (ADMIN_PASSWORD, dev/test).
 * Mémorisé par processus (clé : coût + mot de passe) : évite de re-hacher à chaque `createApp` des tests.
 */
const envHashCache = new Map<string, string>();
function hashEnvPassword(password: string, cost: number): string {
  const key = `${cost}:${password}`;
  let hash = envHashCache.get(key);
  if (!hash) {
    hash = bcrypt.hashSync(password, cost);
    envHashCache.set(key, hash);
  }
  return hash;
}

/** Hash à stocker depuis `config.admin` (hash fourni tel quel, sinon clair haché). */
function hashFromConfig(admin: Config["admin"], cost: number): string {
  if (admin.passwordHash) return admin.passwordHash;
  if (!admin.password) throw new Error("ADMIN_PASSWORD_HASH ou ADMIN_PASSWORD requis pour amorcer le compte admin.");
  return hashEnvPassword(admin.password, cost);
}

/** `bcryptCost` : `config.auth.bcryptCost` (12 par défaut ; 4 possible en NODE_ENV=test). */
export function createAdminService(db: Db, { bcryptCost }: Config["auth"]) {
  const selectRow = db.prepare("SELECT email, password_hash, token_version, updated_at FROM admin_account WHERE id = 1");
  const insertRow = db.prepare(
    `INSERT INTO admin_account (id, email, password_hash, token_version, updated_at)
     VALUES (1, @email, @passwordHash, 0, @updatedAt)
     ON CONFLICT (id) DO UPDATE SET
       email = excluded.email, password_hash = excluded.password_hash,
       token_version = admin_account.token_version + 1, updated_at = excluded.updated_at`,
  );
  const updatePassword = db.prepare(
    "UPDATE admin_account SET password_hash = ?, token_version = token_version + 1, updated_at = ? WHERE id = 1",
  );
  const revokeAll = db.prepare("UPDATE admin_account SET token_version = token_version + 1, updated_at = ? WHERE id = 1");
  const updateEmail = db.prepare(
    "UPDATE admin_account SET email = ?, token_version = token_version + 1, updated_at = ? WHERE id = 1",
  );

  const find = (): AdminAccount | null => {
    const row = selectRow.get() as AccountRow | undefined;
    return row ? toAccount(row) : null;
  };

  const getAccount = (): AdminAccount => {
    const account = find();
    if (!account) throw new Error("Compte admin absent : amorçage non effectué.");
    return account;
  };

  async function checkCurrentPassword(account: AdminAccount, currentPassword: string): Promise<void> {
    if (!(await bcrypt.compare(currentPassword, account.passwordHash))) {
      throw validationError([{ path: "currentPassword", message: WRONG_CURRENT_PASSWORD }]);
    }
  }

  return {
    /** Lecture du compte (null si la table est vide). */
    find,

    /** v1.9 (audit S-03) : déconnexion — incrémente token_version, tous les jetons émis deviennent invalides. */
    revokeTokens(): void {
      revokeAll.run(new Date().toISOString());
    },

    /** Amorçage : crée la ligne depuis l'env si la table est vide. Ensuite la base fait foi. */
    bootstrap(admin: Config["admin"]): { created: boolean } {
      if (find()) return { created: false };
      db.prepare(
        "INSERT OR IGNORE INTO admin_account (id, email, password_hash, token_version, updated_at) VALUES (1, ?, ?, 0, ?)",
      ).run(admin.email.toLowerCase(), hashFromConfig(admin, bcryptCost), new Date().toISOString());
      return { created: true };
    },

    /** Récupération (`npm run reset-admin`) : réécrit la ligne depuis l'env et invalide tous les jetons. */
    async resetFromConfig(admin: Config["admin"]): Promise<AdminAccount> {
      const passwordHash = admin.passwordHash ?? (admin.password ? await bcrypt.hash(admin.password, bcryptCost) : null);
      if (!passwordHash) throw new Error("ADMIN_PASSWORD_HASH ou ADMIN_PASSWORD requis.");
      insertRow.run({ email: admin.email.toLowerCase(), passwordHash, updatedAt: new Date().toISOString() });
      return getAccount();
    },

    /** Vérifie les identifiants en temps constant ; le hash est toujours comparé, même si l'e-mail est faux. */
    async verifyCredentials(email: string, password: string): Promise<AdminAccount | null> {
      const account = getAccount();
      const emailOk = timingSafeEqual(sha256(email.trim().toLowerCase()), sha256(account.email));
      const passwordOk = await bcrypt.compare(password, account.passwordHash);
      return emailOk && passwordOk ? account : null;
    },

    async changePassword(currentPassword: string, newPassword: string): Promise<AdminAccount> {
      const account = getAccount();
      await checkCurrentPassword(account, currentPassword);
      if (newPassword === currentPassword) {
        throw validationError([{ path: "newPassword", message: SAME_PASSWORD }]);
      }
      const hash = await bcrypt.hash(newPassword, bcryptCost);
      updatePassword.run(hash, new Date().toISOString());
      return getAccount();
    },

    async changeEmail(email: string, currentPassword: string): Promise<AdminAccount> {
      const account = getAccount();
      const nextEmail = email.trim().toLowerCase();
      await checkCurrentPassword(account, currentPassword);
      if (nextEmail === account.email) {
        throw validationError([{ path: "email", message: SAME_EMAIL }]);
      }
      updateEmail.run(nextEmail, new Date().toISOString());
      return getAccount();
    },
  };
}

export type AdminService = ReturnType<typeof createAdminService>;

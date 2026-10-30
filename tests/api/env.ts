/** Environnement de test, sans dépendance à createApp (utilisable par config.test.ts). */
export const ADMIN_EMAIL = "admin@ressane.test";
export const ADMIN_PASSWORD = "MotDePasseDeTest-123";
export const JWT_SECRET = "test-secret-0123456789abcdef0123456789abcdef";
export const ALLOWED_ORIGIN = "http://localhost:5173";

export function baseEnv(overrides: Record<string, string | undefined> = {}): Record<string, string | undefined> {
  return {
    NODE_ENV: "test",
    PORT: "3999",
    CORS_ORIGIN: `${ALLOWED_ORIGIN},https://ressane.fr`,
    JWT_SECRET,
    JWT_EXPIRES_IN: "12h",
    ADMIN_EMAIL,
    ADMIN_PASSWORD,
    DATABASE_PATH: ":memory:",
    UPLOAD_MAX_MB: "5",
    APP_TIMEZONE: "Europe/Paris",
    SERVE_CLIENT: "false",
    MAIL_ENABLED: "false",
    BCRYPT_COST: "4", // coût minimal autorisé en NODE_ENV=test (12 par défaut : tests de compte trop lents)
    ...overrides,
  };
}

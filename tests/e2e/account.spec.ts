import { expect, request, test } from "@playwright/test";
import { API_URL, E2E_ADMIN, loginAdmin } from "./helpers";

/**
 * Q11 — Compte admin (API §2 v1.4) : après un changement de mot de passe, l'ancien jeton est refusé et la
 * session ouverte dans le navigateur est déconnectée ; reconnexion avec le nouveau mot de passe seulement.
 * Le mot de passe d'origine est TOUJOURS rétabli (finally) : les autres specs utilisent E2E_ADMIN.
 */

const NEW_PASSWORD = "nouveau-mot-de-passe-e2e";

async function apiLogin(password: string) {
  const ctx = await request.newContext({ baseURL: API_URL });
  const res = await ctx.post("/api/auth/login", { data: { email: E2E_ADMIN.email, password } });
  const status = res.status();
  const token = status === 200 ? ((await res.json()) as { token: string }).token : null;
  await ctx.dispose();
  return { status, token };
}

async function changePassword(token: string, currentPassword: string, newPassword: string) {
  const ctx = await request.newContext({ baseURL: API_URL, extraHTTPHeaders: { Authorization: `Bearer ${token}` } });
  const res = await ctx.patch("/api/auth/password", { data: { currentPassword, newPassword } });
  const body = await res.text();
  await ctx.dispose();
  return { status: res.status(), body };
}

async function me(token: string) {
  const ctx = await request.newContext({ baseURL: API_URL, extraHTTPHeaders: { Authorization: `Bearer ${token}` } });
  const status = (await ctx.get("/api/auth/me")).status();
  await ctx.dispose();
  return status;
}

test.describe("Compte admin : changement de mot de passe", () => {
  test("ancien jeton refusé, session du navigateur déconnectée, reconnexion avec le nouveau mot de passe", async ({ page }) => {
    // Session UI ouverte avec l'ancien mot de passe.
    const admin = await loginAdmin(page);
    const uiToken = await page.evaluate(() => {
      for (const key of Object.keys(localStorage)) {
        const m = (localStorage.getItem(key) ?? "").match(/"token"\s*:\s*"([^"]+)"/);
        if (m) return m[1];
      }
      return null;
    });
    expect(uiToken, "jeton de la session UI introuvable dans localStorage").toBeTruthy();

    const other = await apiLogin(E2E_ADMIN.password);
    expect(other.status).toBe(200);
    let changed = false;
    try {
      const res = await changePassword(other.token!, E2E_ADMIN.password, NEW_PASSWORD);
      expect(res.status, res.body).toBe(200);
      changed = true;
      const fresh = (JSON.parse(res.body) as { token?: string }).token;

      // Anciens jetons (UI et API) refusés ; le nouveau jeton renvoyé fonctionne.
      expect(await me(uiToken!)).toBe(401);
      expect(await me(other.token!)).toBe(401);
      expect(fresh, "PATCH /api/auth/password doit renvoyer un nouveau jeton").toBeTruthy();
      expect(await me(fresh!)).toBe(200);

      // Prochaine action admin dans le navigateur → 401 → déconnexion, fenêtre Admin fermée.
      // (Messages = route admin stricte /api/contact/messages ; Projets passe par une route à auth optionnelle.)
      const unauthorized = page.waitForResponse((r) => r.url().includes("/api/") && r.status() === 401);
      await admin.getByTestId("admin-nav-messages").click();
      await unauthorized;
      await expect(page.getByTestId("window-admin")).toHaveCount(0, { timeout: 15_000 });

      // Ancien mot de passe refusé, nouveau accepté (UI).
      expect((await apiLogin(E2E_ADMIN.password)).status).toBe(401);
      await page.goto("/#/admin");
      const login = page.getByTestId("window-login");
      await expect(login).toBeVisible();
      await login.getByTestId("login-email").fill(E2E_ADMIN.email);
      await login.getByTestId("login-password").fill(E2E_ADMIN.password);
      await login.getByTestId("login-submit").click();
      await expect(login.getByTestId("login-error")).toBeVisible();
      await login.getByTestId("login-password").fill(NEW_PASSWORD);
      await login.getByTestId("login-submit").click();
      await expect(page.getByTestId("window-admin")).toBeVisible();
    } finally {
      if (changed) {
        const now = await apiLogin(NEW_PASSWORD);
        if (now.token) {
          const back = await changePassword(now.token, NEW_PASSWORD, E2E_ADMIN.password);
          expect(back.status, `rétablissement du mot de passe e2e : ${back.body}`).toBe(200);
        }
      }
    }
    expect((await apiLogin(E2E_ADMIN.password)).status).toBe(200);
  });
});

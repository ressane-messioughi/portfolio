import { expect, request, type APIRequestContext, type Page } from "@playwright/test";

export const E2E_ADMIN = { email: "admin-e2e@example.com", password: "mot-de-passe-e2e" };
export const API_URL = `http://localhost:${process.env.E2E_API_PORT ?? "3101"}`;

/** Contexte HTTP authentifié sur l'API e2e (création de données de test indépendantes du seed). */
export async function adminApi(): Promise<APIRequestContext> {
  const anon = await request.newContext({ baseURL: API_URL });
  const res = await anon.post("/api/auth/login", { data: E2E_ADMIN });
  expect(res.status(), await res.text()).toBe(200);
  const { token } = (await res.json()) as { token: string };
  await anon.dispose();
  return request.newContext({ baseURL: API_URL, extraHTTPHeaders: { Authorization: `Bearer ${token}` } });
}

export const unique = (prefix: string) => `${prefix}-${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`;

/** Collecte les erreurs console / pageerror pour vérifier qu'un parcours est propre. */
export function trackErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(`console: ${msg.text()}`);
  });
  return errors;
}

/** Connexion admin par l'UI (#/admin) ; renvoie la fenêtre Admin. */
export async function loginAdmin(page: Page) {
  await page.goto("/#/admin");
  const login = page.getByTestId("window-login");
  await expect(login).toBeVisible();
  await login.getByTestId("login-email").fill(E2E_ADMIN.email);
  await login.getByTestId("login-password").fill(E2E_ADMIN.password);
  await login.getByTestId("login-submit").click();
  const admin = page.getByTestId("window-admin");
  await expect(admin).toBeVisible();
  return admin;
}

/** Date YYYY-MM-DD en Europe/Paris décalée de `offsetDays`. */
export function parisDay(offsetDays = 0): string {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date());
  const d = new Date(`${today}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + offsetDays);
  return d.toISOString().slice(0, 10);
}

/** v1.8 : stockage d'un visiteur qui a déjà vu le démarrage et refusé les cookies (défaut des e2e, cf. playwright.config.ts). */
export const SEEN_STATE = {
  cookies: [],
  origins: [
    {
      origin: `http://localhost:${process.env.E2E_WEB_PORT ?? "5181"}`,
      localStorage: [
        { name: "boot_seen", value: "1" },
        { name: "privacy_notice_seen", value: "1" },
      ],
    },
  ],
};
/** Stockage vide : 1re visite réelle (démarrage + notification d'information). */
export const EMPTY_STATE = { cookies: [], origins: [] };

/**
 * v1.8 : le lecteur audio global est un `new Audio()` hors du DOM. Ce script (page.addInitScript) garde une référence
 * à chaque instance dans `window.__audios` pour pouvoir vérifier la lecture réelle (paused, currentTime, src).
 */
export function trackAudioElements() {
  const w = window as unknown as { __audios: HTMLAudioElement[]; Audio: typeof Audio };
  w.__audios = [];
  const Native = w.Audio;
  const Patched = function (this: unknown, src?: string) {
    const el = new Native(src);
    w.__audios.push(el);
    return el;
  } as unknown as typeof Audio;
  Patched.prototype = Native.prototype;
  w.Audio = Patched;
  const create = Document.prototype.createElement;
  Document.prototype.createElement = function (this: Document, tag: string, opts?: ElementCreationOptions) {
    const el = create.call(this, tag, opts);
    if (String(tag).toLowerCase() === "audio") w.__audios.push(el as HTMLAudioElement);
    return el;
  } as typeof Document.prototype.createElement;
}
/** État des lecteurs audio connus (DOM + instances `new Audio()`). */
export const audioState = () =>
  (window as unknown as { __audios?: HTMLAudioElement[] }).__audios!
    .concat([...document.querySelectorAll("audio")])
    .map((a) => ({ paused: a.paused, t: a.currentTime, src: a.currentSrc || a.src }));

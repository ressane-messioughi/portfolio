import { expect, test } from "@playwright/test";
import { adminApi, loginAdmin, unique } from "./helpers";

// Micro factice par moteur : voir launchOptions des projets dans playwright.config.ts (Q49 / vocal 3 moteurs).

/**
 * Q49 (mémo vocal, partie R-69) — API v1.12 §6 quindecies, avis S4 : aucun chemin automatique n'appelle `getUserMedia`
 * (lien profond `#/memo-vocal`, commande `memo`) ; seul le clic « Enregistrer » le fait.
 * Le parcours complet (micro factice Chromium) sera ajouté avec les testids de F74.
 */

const countGum = () => {
  (window as unknown as { __gum: number }).__gum = 0;
  const md = navigator.mediaDevices;
  if (md?.getUserMedia) {
    const orig = md.getUserMedia.bind(md);
    md.getUserMedia = (c?: MediaStreamConstraints) => {
      (window as unknown as { __gum: number }).__gum++;
      return orig(c);
    };
  }
};
const gum = (page: import("@playwright/test").Page) => page.evaluate(() => (window as unknown as { __gum?: number }).__gum ?? -1);

test.describe("Mémo vocal : jamais de micro sans clic (R-69)", () => {
  test("lien profond #/memo-vocal (et rechargement) → aucun getUserMedia", async ({ page, context }) => {
    await context.addInitScript(countGum);
    await page.goto("/#/memo-vocal");
    await expect(page.getByTestId("window-voice")).toBeVisible();
    await page.waitForTimeout(1500);
    expect(await gum(page)).toBe(0);
    await page.reload();
    await expect(page.getByTestId("window-voice")).toBeVisible();
    await page.waitForTimeout(1500);
    expect(await gum(page)).toBe(0);
  });

  test("commande Terminal `memo` → app ouverte, aucun getUserMedia", async ({ page, context }) => {
    await context.addInitScript(countGum);
    await page.goto("/#/terminal");
    const input = page.getByTestId("terminal-input");
    await input.fill("memo");
    await input.press("Enter");
    await expect(page.getByTestId("window-voice")).toBeVisible();
    await page.waitForTimeout(1500);
    expect(await gum(page)).toBe(0);
  });
});

/**
 * Q49 (F74) — parcours complet avec le micro factice de Chromium : enregistrer → arrêter → réécouter → consentement
 * obligatoire → envoi (multipart) → succès ; refus du micro ; Admin > Messages vocaux (lecture → écouté).
 */
test.describe("Mémo vocal : parcours complet (micro factice)", () => {
  test("enregistrer, réécouter, consentement requis, envoyer, puis Admin : lecture marque écouté", async ({ page, browser }) => {
    const name = unique("Voix");
    await page.addInitScript(() => {
      const w = window as unknown as { __tracksLive: number };
      w.__tracksLive = 0;
      const orig = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
      navigator.mediaDevices.getUserMedia = async (c) => {
        const s = await orig(c);
        for (const t of s.getTracks()) {
          w.__tracksLive++;
          const stop = t.stop.bind(t);
          t.stop = () => { if (t.readyState === "live") w.__tracksLive--; stop(); };
        }
        return s;
      };
    });
    await page.goto("/#/memo-vocal");
    const app = page.getByTestId("voice-app");
    await expect(app).toBeVisible();
    await expect(app).toHaveAttribute("data-rr-block", /.*/);
    const rec = app.getByTestId("voice-record");
    await rec.click();
    await expect(rec).toHaveAttribute("aria-pressed", "true");
    await expect(app.getByTestId("voice-timer")).toHaveText(/0:0[1-9]|00:0[1-9]/, { timeout: 5000 });
    await page.waitForTimeout(1500);
    await rec.click();
    await expect(app.getByTestId("voice-play")).toBeVisible(); // le bouton d'enregistrement cède la place à la réécoute
    // Piste micro arrêtée après l'enregistrement.
    expect(await page.evaluate(() => (window as unknown as { __tracksLive?: number }).__tracksLive ?? 0)).toBe(0);
    await expect(app.getByTestId("voice-play")).toBeVisible();
    await expect(app.getByTestId("voice-audio")).toBeAttached();

    const form = app.getByTestId("voice-form");
    await expect(form).toBeVisible();
    const consent = app.getByTestId("voice-consent");
    await expect(consent).not.toBeChecked();
    const send = app.getByTestId("voice-send");
    await expect(send).toBeDisabled();
    await form.locator('[name="name"]').fill(name);
    await form.locator('[name="email"]').fill("voix@example.com");
    await consent.check();
    await expect(send).toBeEnabled();
    const post = page.waitForResponse((r) => r.url().endsWith("/api/voice-messages") && r.request().method() === "POST");
    await send.click();
    const res = await post;
    expect(res.status(), await res.text()).toBe(201);
    expect(res.request().headers()["content-type"]).toMatch(/^multipart\/form-data/);
    await expect(app.getByTestId("voice-success")).toBeVisible();
    await expect(app.getByTestId("voice-again")).toBeVisible();

    // Admin : message présent, lecture → écouté.
    const api = await adminApi();
    type VM = { id: number; name: string; listened: boolean; durationSec: number };
    const items = async () => { const j = await (await api.get("/api/voice-messages")).json(); return (Array.isArray(j) ? j : j.items) as VM[]; };
    const list = await items();
    const msg = list.find((m) => m.name === name)!;
    expect(msg, "message vocal en base").toBeTruthy();
    expect(msg.listened).toBe(false);
    expect(msg.durationSec).toBeGreaterThanOrEqual(1);
    const ctx = await browser.newContext({ storageState: { cookies: [], origins: [{ origin: new URL(page.url()).origin, localStorage: [{ name: "boot_seen", value: "1" }, { name: "privacy_notice_seen", value: "1" }] }] } });
    const ap = await ctx.newPage();
    const admin = await loginAdmin(ap);
    await admin.getByTestId("admin-nav-vocaux").click();
    await expect(admin.getByTestId("voice-admin")).toBeVisible();
    const audio = ap.waitForResponse((r) => r.url().endsWith(`/api/voice-messages/${msg.id}/audio`));
    await admin.getByTestId(`voice-admin-play-${msg.id}`).click();
    expect((await audio).status()).toBeLessThan(300);
    await expect.poll(async () => (await items()).find((m) => m.id === msg.id)?.listened).toBe(true);
    await api.delete(`/api/voice-messages/${msg.id}`);
    await api.dispose();
    await ctx.close();
  });
});

test.describe("Mémo vocal : micro refusé", () => {
  test("getUserMedia refusé → message « Accès au micro refusé… », aucun envoi possible", async ({ page, context }) => {
    await context.addInitScript(() => {
      Object.defineProperty(MediaDevices.prototype, "getUserMedia", { configurable: true, writable: true, value: () => Promise.reject(new DOMException("refus", "NotAllowedError")) });
    });
    await page.goto("/#/memo-vocal");
    const app = page.getByTestId("voice-app");
    await app.getByTestId("voice-record").click();
    await expect(app.getByTestId("voice-error")).toContainText("Accès au micro refusé");
    await expect(app.getByTestId("voice-form")).toHaveCount(0);
  });
});

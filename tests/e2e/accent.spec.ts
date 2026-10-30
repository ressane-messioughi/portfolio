import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { expectNoAxeViolations } from "./a11y-shared";
import { adminApi, loginAdmin } from "./helpers";

/** Q34 (accent + bouton CV) — API v1.10 §6 bis : accentColor (8 presets AA), cvButton, intégrée Terminal `cv download`. */

const ACCENTS = ["orange", "blue", "purple", "pink", "red", "yellow", "green", "graphite"] as const;
const CV_DEFAULT = { enabled: true, label: "Télécharger le CV (PDF)", desktopPlacement: "headline", ios: true };

let api: APIRequestContext;
test.beforeAll(async () => {
  api = await adminApi();
});
test.afterAll(async () => {
  await api.patch("/api/settings", { data: { accentColor: "orange", cvButton: CV_DEFAULT } });
  await api.dispose();
});
const patch = async (data: Record<string, unknown>) => {
  const r = await api.patch("/api/settings", { data });
  expect(r.status(), await r.text()).toBe(200);
};
async function desktop(page: Page) {
  await page.goto("/");
  await expect(page.getByTestId("desktop")).toBeVisible();
}

test.describe("Couleur d'accent", () => {
  test("orange par défaut (<html data-accent>) ; changée depuis Admin > Apparence sans rechargement ; persistée", async ({ page }) => {
    await patch({ accentColor: "orange" });
    await desktop(page);
    await expect(page.locator("html")).toHaveAttribute("data-accent", "orange");
    const admin = await loginAdmin(page);
    await admin.getByTestId("admin-nav-apparence").click();
    const picker = page.getByTestId("accent-picker");
    await expect(picker).toHaveAttribute("role", "radiogroup");
    await expect(picker.getByTestId("accent-orange")).toHaveAttribute("aria-checked", "true");
    for (const a of ACCENTS) await expect(picker.getByTestId(`accent-${a}`)).toHaveAttribute("role", "radio");
    await page.evaluate(() => ((window as unknown as { __noReload: number }).__noReload = 1));
    const saved = page.waitForResponse((r) => r.url().endsWith("/api/settings") && r.request().method() === "PATCH");
    await picker.getByTestId("accent-green").click();
    expect((await saved).status()).toBe(200);
    await expect(page.locator("html")).toHaveAttribute("data-accent", "green");
    await expect(picker.getByTestId("accent-green")).toHaveAttribute("aria-checked", "true");
    expect(await page.evaluate(() => (window as unknown as { __noReload?: number }).__noReload)).toBe(1);
    // Clavier : flèches dans le radiogroup.
    await picker.getByTestId("accent-green").focus();
    const kb = page.waitForResponse((r) => r.url().endsWith("/api/settings") && r.request().method() === "PATCH");
    await page.keyboard.press("ArrowRight");
    await kb;
    await expect(picker.getByTestId("accent-graphite")).toHaveAttribute("aria-checked", "true");
    await expect(picker.getByTestId("accent-graphite")).toBeFocused();
    await desktop(page);
    await expect(page.locator("html")).toHaveAttribute("data-accent", /^(green|graphite)$/);
  });

  test("valeur inconnue côté client → orange", async ({ page }) => {
    await page.route("**/api/settings", async (route) => {
      if (route.request().method() !== "GET") return route.continue();
      const res = await route.fetch();
      const json = await res.json();
      await route.fulfill({ response: res, json: { ...json, accentColor: "fuchsia" } });
    });
    await desktop(page);
    await expect(page.locator("html")).toHaveAttribute("data-accent", "orange");
  });

  for (const scheme of ["light", "dark"] as const) {
    for (const a of ACCENTS) {
      test(`contraste axe — mode ${scheme === "light" ? "clair" : "sombre"}, accent ${a} (bureau + CV, Admin > Apparence)`, async ({ page }) => {
        test.setTimeout(120_000);
        await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
        await patch({ accentColor: a });
        await page.goto(`/?accent=${a}#/cv`); // query distincte : vrai rechargement, réglages relus
        await expect(page.locator("html")).toHaveAttribute("data-accent", a);
        await expect(page.getByTestId("cv-download")).toBeVisible();
        await expectNoAxeViolations(page, `${scheme} ${a} — bureau + CV`);
        const admin = await loginAdmin(page);
        await admin.getByTestId("admin-nav-apparence").click();
        await expect(page.getByTestId("accent-picker").getByTestId(`accent-${a}`)).toHaveAttribute("aria-checked", "true");
        await expectNoAxeViolations(page, `${scheme} ${a} — Admin > Apparence`, '[data-testid="window-admin"]');
      });
    }
  }
});

test.describe("Bouton « Télécharger le CV (PDF) »", () => {
  test("bureau : sous le texte d'accueil par défaut ; téléchargement du cvUrl (même origine, attribut download)", async ({ page }) => {
    await patch({ cvButton: CV_DEFAULT, headline: { enabled: true } });
    await desktop(page);
    const btn = page.getByTestId("desktop-cv-button");
    await expect(btn).toBeVisible();
    await expect(btn).toHaveText(/Télécharger le CV \(PDF\)/);
    await expect(btn).toHaveAttribute("href", "/assets/CV-MESSIOUGHI-RESSANE.pdf");
    expect(await btn.getAttribute("download")).not.toBeNull();
    const [dl] = await Promise.all([page.waitForEvent("download"), btn.click()]);
    expect(dl.suggestedFilename()).toMatch(/\.pdf$/i);
  });

  test("libellé, emplacement widget, headline masqué → affiché comme widget ; désactivé → absent du bureau (l'app CV le garde)", async ({ page }) => {
    await patch({ cvButton: { label: "Mon CV" } });
    await desktop(page);
    await expect(page.getByTestId("desktop-cv-button")).toHaveText(/Mon CV/);
    await patch({ cvButton: { desktopPlacement: "widget" } });
    await desktop(page);
    await expect(page.getByTestId("desktop-item-widget:cv-download").getByTestId("desktop-cv-button")).toBeVisible();
    await patch({ cvButton: { desktopPlacement: "headline" }, headline: { enabled: false } });
    await desktop(page);
    await expect(page.getByTestId("desktop-item-widget:cv-download").getByTestId("desktop-cv-button")).toBeVisible();
    await patch({ cvButton: { enabled: false }, headline: { enabled: true } });
    await desktop(page);
    await expect(page.getByTestId("desktop-cv-button")).toHaveCount(0);
    await page.goto("/#/cv");
    await expect(page.getByTestId("cv-download")).toHaveText(/Mon CV/);
    await patch({ cvButton: CV_DEFAULT });
  });

  test("Terminal : `cv download` → « Téléchargement du CV… » et téléchargement du PDF", async ({ page }) => {
    await page.goto("/#/terminal");
    const app = page.getByTestId("terminal-app");
    const input = app.getByTestId("terminal-input");
    await input.fill("cv download");
    const [dl] = await Promise.all([page.waitForEvent("download"), input.press("Enter")]);
    expect(dl.suggestedFilename()).toMatch(/\.pdf$/i);
    await expect(app.getByTestId("terminal-entry").last()).toContainText("Téléchargement du CV…");
  });
});

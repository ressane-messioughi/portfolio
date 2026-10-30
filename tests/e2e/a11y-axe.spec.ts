import { expect, test } from "@playwright/test";
import { adminApi, loginAdmin } from "./helpers";
import {
  DEFAULT_SETTINGS,
  expectNoAxeViolations,
  measureTextContrast,
  patchSettings,
  registryApps,
  sceneIds,
  uploadSolidPng,
} from "./a11y-shared";

/**
 * Audit axe-core WCAG 2.1 AA (desktop 1440×900) : bureau, chaque app publique, chaque section Admin,
 * et contraste du texte d'accueil sur chaque fond (scènes du client + images unies claire et sombre).
 * Le mobile est couvert par a11y-axe.mobile.spec.ts (projet Pixel 7).
 */

// Toutes les apps publiques du registre client (la liste suit automatiquement les ajouts v1.6).
const PUBLIC_APPS = registryApps().filter((a) => !a.requiresAuth);
// Garde-fou : si l'analyse du registre casse, l'audit ne doit pas devenir vert par absence de cas.
test("registre : apps publiques détectées", () => {
  expect(PUBLIC_APPS.map((a) => a.id)).toEqual(expect.arrayContaining(["projects", "cv", "blog", "contact", "about", "login"]));
});

test.describe("Accessibilité — axe-core WCAG 2.1 AA (desktop, mode sombre)", () => {
  // Playwright émule « light » par défaut et le client suit prefers-color-scheme : thème sombre explicite.
  test.use({ colorScheme: "dark" });
  test.beforeEach(async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce", colorScheme: "dark" });
  });

  test("bureau (aucune fenêtre)", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByTestId("desktop")).toBeVisible();
    await page.waitForLoadState("networkidle");
    await expectNoAxeViolations(page, "bureau");
  });

  test("bureau : menu déroulant ouvert, Spotlight, Centre de contrôle", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByTestId("desktop")).toBeVisible();
    await page.getByTestId("menubar-logo").click();
    await expect(page.getByRole("menu")).toBeVisible();
    await expectNoAxeViolations(page, "menu du logo ouvert");
    await page.keyboard.press("Escape");
    await page.getByTestId("menubar-search").click();
    await expect(page.getByTestId("spotlight")).toBeVisible();
    await expectNoAxeViolations(page, "Spotlight");
    await page.keyboard.press("Escape");
    await page.getByTestId("menubar-control-center").click();
    await expect(page.getByTestId("control-center")).toBeVisible();
    await expectNoAxeViolations(page, "Centre de contrôle");
  });

  for (const app of PUBLIC_APPS) {
    test(`app ${app.id}`, async ({ page }) => {
      await page.goto(`/#/${app.hash}`);
      const win = page.getByTestId(`window-${app.id}`);
      await expect(win).toBeVisible();
      await page.waitForLoadState("networkidle");
      await expect(win.getByTestId("loading-state")).toHaveCount(0);
      await expectNoAxeViolations(page, `fenêtre ${app.id}`);
    });
  }

  test("Admin : chaque section", async ({ page }) => {
    const admin = await loginAdmin(page);
    const nav = admin.locator('[data-testid^="admin-nav-"]');
    await expect(nav.first()).toBeVisible();
    const ids = await nav.evaluateAll((els) => els.map((e) => e.getAttribute("data-testid")!));
    expect(ids.length).toBeGreaterThanOrEqual(5);
    const failures: string[] = [];
    for (const testId of ids) {
      await admin.getByTestId(testId).click();
      await page.waitForLoadState("networkidle");
      await expect(admin.getByTestId("loading-state")).toHaveCount(0);
      try {
        await expectNoAxeViolations(page, `Admin ${testId}`);
      } catch (err) {
        failures.push(String((err as Error).message).slice(0, 2500));
      }
    }
    expect(failures, "sections Admin avec violations").toEqual([]);
  });
});

test.describe("Accessibilité — contraste du texte d'accueil sur chaque fond", () => {
  test.afterAll(async () => {
    const api = await adminApi();
    await patchSettings(api, DEFAULT_SETTINGS);
    await api.dispose();
  });

  const backgrounds: Array<{ name: string; scene?: string; image?: string }> = [
    ...sceneIds().map((scene) => ({ name: `scène ${scene}`, scene })),
    { name: "image unie blanche", image: "#ffffff" },
    { name: "image unie claire (#e8e8e8)", image: "#e8e8e8" },
    { name: "image unie noire", image: "#000000" },
  ];

  for (const bgCase of backgrounds) {
    test(`texte d'accueil lisible — ${bgCase.name}`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.goto("/");
      const api = await adminApi();
      if (bgCase.scene) {
        await patchSettings(api, { wallpaperMode: "scene", wallpaperScene: bgCase.scene, headline: DEFAULT_SETTINGS.headline });
      } else {
        const url = await uploadSolidPng(page, api, bgCase.image!);
        await patchSettings(api, { wallpaperMode: "image", wallpaperImageUrl: url, headline: DEFAULT_SETTINGS.headline });
      }
      await api.dispose();

      await page.reload();
      await expect(page.getByTestId("desktop-headline")).toBeVisible();
      if (bgCase.image) await expect(page.getByTestId("wallpaper-image").last()).toBeVisible();
      await page.waitForLoadState("networkidle");
      await page.waitForTimeout(800); // fin des fondus d'apparition

      // 24 px semi-gras = grand texte (≥ 18,66 px gras) → 3:1 ; sous-titre 13,5 px → 4,5:1.
      const title = await measureTextContrast(page, '[data-testid="desktop-headline"] h1');
      const subtitle = await measureTextContrast(page, '[data-testid="desktop-headline"] p');
      expect(title.pixels, "aucun pixel de glyphe détecté (titre)").toBeGreaterThan(50);
      expect(subtitle.pixels, "aucun pixel de glyphe détecté (sous-titre)").toBeGreaterThan(50);
      expect(title.p5, `contraste titre ${bgCase.name} (médiane ${title.median})`).toBeGreaterThanOrEqual(3);
      expect(subtitle.p5, `contraste sous-titre ${bgCase.name} (médiane ${subtitle.median})`).toBeGreaterThanOrEqual(4.5);
      // axe limité au texte d'accueil (sur un canvas, axe classe le contraste « incomplete », d'où la mesure ci-dessus).
      await expectNoAxeViolations(page, `texte d'accueil — ${bgCase.name}`, '[data-testid="desktop-headline"]');

    });
  }
});

test.describe("Accessibilité — axe-core WCAG 2.1 AA en mode clair (v1.6)", () => {
  test.use({ colorScheme: "light" });
  test.beforeEach(async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce", colorScheme: "light" });
  });

  test("chaque app publique : data-theme=\"light\" et aucune violation", async ({ page }) => {
    const failures: string[] = [];
    for (const app of PUBLIC_APPS) {
      await page.goto(`/#/${app.hash}`);
      const win = page.getByTestId(`window-${app.id}`);
      await expect(win).toBeVisible();
      await expect(win, `fenêtre ${app.id} pas en thème clair`).toHaveAttribute("data-theme", "light");
      await page.waitForLoadState("networkidle");
      await expect(win.getByTestId("loading-state")).toHaveCount(0);
      try {
        await expectNoAxeViolations(page, `clair — fenêtre ${app.id}`);
      } catch (err) {
        failures.push(String((err as Error).message).slice(0, 2500));
      }
    }
    expect(failures, "apps en mode clair avec violations").toEqual([]);
  });

  test("menus, Spotlight, Centre de contrôle en mode clair", async ({ page }) => {
    await page.goto("/");
    await page.getByTestId("menubar-logo").click();
    await expect(page.getByRole("menu")).toHaveAttribute("data-theme", "light");
    await expectNoAxeViolations(page, "clair — menu");
    await page.keyboard.press("Escape");
    await page.getByTestId("menubar-search").click();
    await expect(page.getByTestId("spotlight")).toHaveAttribute("data-theme", "light");
    await expectNoAxeViolations(page, "clair — Spotlight");
    await page.keyboard.press("Escape");
    await page.getByTestId("menubar-control-center").click();
    await expect(page.getByTestId("control-center")).toHaveAttribute("data-theme", "light");
    await expectNoAxeViolations(page, "clair — Centre de contrôle");
  });

  test("bascule cc-dark-mode : force le sombre malgré prefers-color-scheme clair, mémorisée", async ({ page }) => {
    await page.goto("/#/contact");
    const win = page.getByTestId("window-contact");
    await expect(win).toHaveAttribute("data-theme", "light");
    await page.getByTestId("menubar-control-center").click();
    const sw = page.getByTestId("cc-dark-mode");
    await expect(sw).toHaveAttribute("role", "switch");
    await sw.click();
    await expect(win).toHaveAttribute("data-theme", "dark");
    await page.reload();
    await expect(page.getByTestId("window-contact")).toHaveAttribute("data-theme", "dark");
  });

  test("Admin : chaque section en mode clair", async ({ page }) => {
    const admin = await loginAdmin(page);
    await expect(page.getByTestId("window-admin")).toHaveAttribute("data-theme", "light");
    const ids = await admin.locator('[data-testid^="admin-nav-"]').evaluateAll((els) => els.map((e) => e.getAttribute("data-testid")!));
    const failures: string[] = [];
    for (const testId of ids) {
      await admin.getByTestId(testId).click();
      await page.waitForLoadState("networkidle");
      await expect(admin.getByTestId("loading-state")).toHaveCount(0);
      try {
        await expectNoAxeViolations(page, `clair — Admin ${testId}`);
      } catch (err) {
        failures.push(String((err as Error).message).slice(0, 2500));
      }
    }
    expect(failures, "sections Admin en mode clair avec violations").toEqual([]);
  });
});

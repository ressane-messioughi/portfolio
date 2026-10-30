import { expect, test } from "@playwright/test";
import { expectNoAxeViolations } from "./a11y-shared";

/** Audit axe-core WCAG 2.1 AA en mobile (projet Pixel 7) : accueil iOS et chaque écran d'app. */
test.describe("Accessibilité — axe-core WCAG 2.1 AA (mobile)", () => {
  test.use({ colorScheme: "dark" }); // thème explicite (Playwright émule « light » par défaut)
  test.beforeEach(async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce", colorScheme: "dark" });
  });

  test("écran d'accueil", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByTestId("mobile-home")).toBeVisible();
    await page.waitForLoadState("networkidle");
    await expectNoAxeViolations(page, "accueil mobile");
  });

  test("chaque app", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByTestId("mobile-grid")).toBeVisible();
    const ids = await page
      .locator('[data-testid^="mobile-app-"]')
      .evaluateAll((els) => els.map((e) => e.getAttribute("data-testid")!.replace("mobile-app-", "")));
    expect(ids.length).toBeGreaterThan(3);
    const failures: string[] = [];
    for (const id of ids) {
      await page.getByTestId(`mobile-app-${id}`).click();
      await expect(page.getByTestId(`mobile-screen-${id}`)).toBeVisible();
      await page.waitForLoadState("networkidle");
      // Analyse sur l'écran stabilisé : squelette retiré et animations d'ouverture (zoom, fondu) terminées.
      await expect(page.getByTestId("mobile-app-skeleton")).toHaveCount(0);
      await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running" || a.effect?.getTiming().iterations === Infinity));
      try {
        await expectNoAxeViolations(page, `mobile ${id}`);
      } catch (err) {
        failures.push(String((err as Error).message).slice(0, 2500));
      }
      await page.getByTestId("mobile-back").click();
      await expect(page.getByTestId(`mobile-screen-${id}`)).toHaveCount(0);
    }
    expect(failures, "écrans mobiles avec violations").toEqual([]);
  });
});

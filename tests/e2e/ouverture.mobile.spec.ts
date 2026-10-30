import { expect, test } from "@playwright/test";
import { installOpenProbe, measureOpen } from "./chargement-shared";

/** Fluidité (mobile) : l'animation d'ouverture d'une app commence moins de 100 ms après le toucher. */
test.describe("Ouverture des apps (mobile)", () => {
  for (const id of ["about", "projects", "contact"]) {
    test(`icône → ${id} : animation commencée < 100 ms après le toucher`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: "no-preference" });
      await page.addInitScript(installOpenProbe);
      await page.goto("/");
      await expect(page.getByTestId("mobile-home")).toBeVisible();
      await page.waitForLoadState("networkidle");
      const r = await measureOpen(page, `[data-testid="mobile-screen-${id}"]`, () => page.getByTestId(`mobile-app-${id}`).tap());
      test.info().annotations.push({ type: "délai", description: `${r.delay} ms (${r.state})` });
      expect(r.delay, `toucher → 1re image de l'écran (${r.state})`).toBeLessThan(100);
      expect(r.anim, `écran affiché directement dans son état final (${r.state})`).toBe(true);
    });
  }
});

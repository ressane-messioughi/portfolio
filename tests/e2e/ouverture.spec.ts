import { expect, test } from "@playwright/test";
import { installOpenProbe, measureOpen } from "./chargement-shared";

/** Fluidité (bureau) : l'animation d'ouverture d'une fenêtre commence moins de 100 ms après le clic sur le Dock. */
test.describe("Ouverture des apps (bureau)", () => {
  for (const id of ["about", "projects", "contact"]) {
    test(`Dock → ${id} : animation commencée < 100 ms après le clic`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: "no-preference" });
      await page.addInitScript(installOpenProbe);
      await page.goto("/");
      await expect(page.getByTestId("desktop")).toBeVisible();
      await page.waitForLoadState("networkidle");
      const r = await measureOpen(page, `[data-testid="window-${id}"]`, () => page.getByTestId(`dock-item-${id}`).click());
      test.info().annotations.push({ type: "délai", description: `${r.delay} ms (${r.state})` });
      expect(r.delay, `clic → 1re image de la fenêtre (${r.state})`).toBeLessThan(100);
      expect(r.anim, `fenêtre affichée directement dans son état final (${r.state})`).toBe(true);
    });
  }
});

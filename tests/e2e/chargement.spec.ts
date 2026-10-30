import { expect, test } from "@playwright/test";
import { captureDuringLoad, chooseAdminMedia, installLoadObserver, loadObservations, slowSettingsAndUploads } from "./chargement-shared";

/** Un seul fond (bureau) : l'admin a choisi une image → la scène par défaut n'apparaît à aucun moment du chargement. */
test.describe("Chargement : un seul fond (bureau)", () => {
  test("réseau ralenti : jamais la scène par défaut, puis l'image choisie", async ({ page }, info) => {
    const media = await chooseAdminMedia();
    try {
      await page.addInitScript(installLoadObserver);
      await slowSettingsAndUploads(page);
      await page.goto("/");
      const img = page.getByTestId("wallpaper-image").last();
      const shots = await captureDuringLoad(page, info, async () => (await img.getAttribute("data-loaded")) === "true");
      await expect(page.getByTestId("wallpaper")).toHaveAttribute("data-mode", "image");
      await expect(img).toHaveAttribute("data-loaded", "true");
      expect(await img.evaluate((el: HTMLImageElement) => el.currentSrc || el.src)).toContain("/uploads/");
      const obs = await loadObservations(page);
      info.annotations.push({ type: "captures", description: String(shots) });
      expect(obs.scene, "instants (ms) où la scène par défaut était affichée").toEqual([]);
    } finally {
      await media.restore();
    }
  });
});

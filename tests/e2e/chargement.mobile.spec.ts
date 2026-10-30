import { expect, test } from "@playwright/test";
import { captureDuringLoad, chooseAdminMedia, installLoadObserver, loadObservations, slowSettingsAndUploads } from "./chargement-shared";

/** Un seul fond (mobile) : ni scène par défaut ni portrait par défaut quand l'admin a choisi fond et photo. */
test.describe("Chargement : un seul fond (mobile)", () => {
  test("réseau ralenti : jamais la scène ni le portrait par défaut, puis les médias choisis", async ({ page }, info) => {
    const media = await chooseAdminMedia();
    try {
      await page.addInitScript(installLoadObserver);
      await slowSettingsAndUploads(page);
      await page.goto("/");
      await expect(page.getByTestId("mobile-home")).toBeVisible();
      const img = page.getByTestId("wallpaper-image").last();
      const photo = page.getByTestId("mobile-widget-photo").locator("img");
      const shots = await captureDuringLoad(
        page,
        info,
        async () => (await img.getAttribute("data-loaded")) === "true" && (await photo.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0)),
      );
      await expect(page.getByTestId("wallpaper")).toHaveAttribute("data-mode", "image");
      await expect(img).toHaveAttribute("data-loaded", "true");
      expect(await photo.evaluate((el: HTMLImageElement) => el.currentSrc || el.src)).toContain("/uploads/");
      const obs = await loadObservations(page);
      info.annotations.push({ type: "captures", description: String(shots) });
      expect(obs.scene, "instants (ms) où la scène par défaut était affichée").toEqual([]);
      expect(obs.avatar, "portrait par défaut affiché").toEqual([]);
    } finally {
      await media.restore();
    }
  });
});

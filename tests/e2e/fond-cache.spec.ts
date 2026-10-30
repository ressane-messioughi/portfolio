import { test } from "@playwright/test";
import { cachedVisit, staleVisit } from "./fond-cache-shared";

/** Visite suivante (bureau) avec settings_cache et wallpaper_shell_desktop remplis par une 1re visite. */
test.describe("Fond : visite suivante avec cache (bureau)", () => {
  test("cache à jour : dès la 1re capture le fond en cache, sans dégradé ni fond intermédiaire", async ({ page }, info) => {
    await cachedVisit(page, info, "desktop");
  });
  test("cache périmé : un seul fondu vers le nouveau fond, sans 3e état", async ({ page }, info) => {
    await staleVisit(page, info, "desktop");
  });
});

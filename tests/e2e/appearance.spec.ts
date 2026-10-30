import { expect, test, type Locator, type Page } from "@playwright/test";
import { DEFAULT_SETTINGS, patchSettings, sceneIds } from "./a11y-shared";
import { SEEN_STATE, adminApi, loginAdmin } from "./helpers";

/**
 * Q9/Q12 — Admin > Apparence (v1.5) : chaque réglage s'applique au bureau SANS rechargement, persiste après
 * rechargement, puis réinitialisation. Le bureau reste derrière la fenêtre Admin : on vérifie directement dessus.
 */

async function resetSettings() {
  const api = await adminApi();
  await patchSettings(api, { ...DEFAULT_SETTINGS, headline: { ...DEFAULT_SETTINGS.headline, backdrop: "glass" } });
  await api.dispose();
}

async function openAppearance(page: Page): Promise<Locator> {
  const admin = await loginAdmin(page);
  await admin.getByTestId("admin-nav-apparence").click();
  const panel = admin.getByTestId("admin-appearance");
  await expect(panel).toBeVisible();
  return panel;
}

/** Bascule un Switch (role=switch) et attend l'état demandé. */
async function setSwitch(sw: Locator, on: boolean) {
  await expect(sw).toBeEnabled();
  if ((await sw.getAttribute("aria-checked")) !== String(on)) await sw.click();
  await expect(sw).toHaveAttribute("aria-checked", String(on));
}

test.describe("Admin > Apparence (v1.5) — bureau configurable", () => {
  test.beforeEach(resetSettings);
  test.afterAll(resetSettings);

  test("scène animée : chaque scène du client s'applique sans rechargement, persiste au rechargement", async ({ page }) => {
    const panel = await openAppearance(page);
    const root = page.getByTestId("wallpaper-scene-root");
    await expect(page.getByTestId("wallpaper")).toHaveAttribute("data-mode", "scene");
    await expect(root).toHaveAttribute("data-scene", "city-night");
    const ids = sceneIds();
    expect(ids.length, "scènes lues dans client/src/wallpaper/scenes.ts").toBeGreaterThanOrEqual(3);

    for (const id of ids.filter((s) => s !== "city-night")) {
      await panel.getByTestId(`appearance-scene-${id}`).click();
      await expect(root, `scène ${id} non appliquée sans rechargement`).toHaveAttribute("data-scene", id);
    }
    const last = ids.filter((s) => s !== "city-night").at(-1)!;
    await page.reload();
    await expect(page.getByTestId("wallpaper-scene-root")).toHaveAttribute("data-scene", last);
    const api = await adminApi();
    expect((await (await api.get("/api/settings")).json()).wallpaperScene).toBe(last);
    await api.dispose();
  });

  test("image : préréglage puis retour au fond animé", async ({ page }) => {
    const panel = await openAppearance(page);
    await panel.getByTestId("wallpaper-option-aube").click();
    await expect(page.getByTestId("wallpaper")).toHaveAttribute("data-mode", "image");
    await expect(page.getByTestId("wallpaper-image").last()).toBeVisible();
    await expect(panel.getByTestId("appearance-current")).toHaveText("Aube");
    await page.reload();
    await expect(page.getByTestId("wallpaper-image").last()).toBeVisible();

    await page.goto("/#/admin/apparence");
    const panel2 = page.getByTestId("admin-appearance");
    await panel2.getByTestId("appearance-mode-scene").click();
    await expect(page.getByTestId("wallpaper")).toHaveAttribute("data-mode", "scene");
    await expect(page.getByTestId("wallpaper-image")).toHaveCount(0);
  });

  test("widget photo : masquer / taille / réafficher, sans rechargement", async ({ page }) => {
    const panel = await openAppearance(page);
    const widget = page.getByTestId("desktop-photo-widget");
    await expect(widget).toBeVisible();
    await expect(widget).toHaveAttribute("data-size", "medium");

    await panel.getByTestId("appearance-photo-size-large").click();
    await expect(widget).toHaveAttribute("data-size", "large");

    await setSwitch(panel.getByTestId("appearance-photo-enabled"), false);
    await expect(widget).toHaveCount(0);
    await page.reload();
    await expect(page.getByTestId("desktop-photo-widget")).toHaveCount(0);

    await page.goto("/#/admin/apparence");
    await setSwitch(page.getByTestId("appearance-photo-enabled"), true);
    await expect(page.getByTestId("desktop-photo-widget")).toHaveAttribute("data-size", "large");
  });

  test("texte d'accueil : titre et sous-titre modifiés (Entrée / sortie du champ), masqué puis réaffiché", async ({ page }) => {
    const panel = await openAppearance(page);
    const headline = page.getByTestId("desktop-headline");
    await expect(headline).toContainText("Ressane Messioughi");

    const title = panel.getByTestId("appearance-headline-title");
    await title.fill("Bienvenue sur mon bureau E2E");
    await title.press("Enter");
    await expect(headline.locator("h1")).toHaveText("Bienvenue sur mon bureau E2E");

    const subtitle = panel.getByTestId("appearance-headline-subtitle");
    await subtitle.fill("Sous-titre E2E");
    await subtitle.blur();
    await expect(headline.locator("p")).toHaveText("Sous-titre E2E");

    await subtitle.fill("");
    await subtitle.blur();
    await expect(headline.locator("p")).toHaveCount(0);

    await page.reload();
    await expect(page.getByTestId("desktop-headline").locator("h1")).toHaveText("Bienvenue sur mon bureau E2E");

    await page.goto("/#/admin/apparence");
    await setSwitch(page.getByTestId("appearance-headline-enabled"), false);
    await expect(page.getByTestId("desktop-headline")).toHaveCount(0);
    await setSwitch(page.getByTestId("appearance-headline-enabled"), true);
    await expect(page.getByTestId("desktop-headline")).toBeVisible();
  });

  test("fond du texte d'accueil (v1.6) : verre par défaut, « aucun » puis retour, sans rechargement", async ({ page }) => {
    const panel = await openAppearance(page);
    const headline = page.getByTestId("desktop-headline");
    await expect(headline).toHaveAttribute("data-backdrop", "glass");
    await panel.getByTestId("appearance-headline-backdrop-none").click();
    await expect(headline).toHaveAttribute("data-backdrop", "none");
    await page.reload();
    await expect(page.getByTestId("desktop-headline")).toHaveAttribute("data-backdrop", "none");
    await page.goto("/#/admin/apparence");
    await page.getByTestId("appearance-headline-backdrop-glass").click();
    await expect(page.getByTestId("desktop-headline")).toHaveAttribute("data-backdrop", "glass");
  });

  test("titre vide : non enregistré, le bureau garde l'ancien titre", async ({ page }) => {
    const panel = await openAppearance(page);
    const title = panel.getByTestId("appearance-headline-title");
    await title.fill("");
    await title.press("Enter");
    await expect(page.getByTestId("desktop-headline").locator("h1")).toHaveText("Ressane Messioughi");
    const api = await adminApi();
    expect((await (await api.get("/api/settings")).json()).headline.title).toBe("Ressane Messioughi");
    await api.dispose();
  });

  test("widget calendrier : masquer puis réafficher, sans rechargement", async ({ page }) => {
    const panel = await openAppearance(page);
    const calendar = page.getByTestId("widget-calendar");
    await expect(calendar).toBeVisible();
    await setSwitch(panel.getByTestId("appearance-widget-calendar"), false);
    await expect(calendar).toHaveCount(0);
    await page.reload();
    await expect(page.getByTestId("widget-calendar")).toHaveCount(0);
    await page.goto("/#/admin/apparence");
    await setSwitch(page.getByTestId("appearance-widget-calendar"), true);
    await expect(page.getByTestId("widget-calendar")).toBeVisible();
  });

  test("tout désactiver puis réinitialiser : le bureau revient aux valeurs par défaut", async ({ page }) => {
    const panel = await openAppearance(page);
    await setSwitch(panel.getByTestId("appearance-photo-enabled"), false);
    await setSwitch(panel.getByTestId("appearance-headline-enabled"), false);
    await setSwitch(panel.getByTestId("appearance-widget-calendar"), false);
    await expect(page.getByTestId("desktop-photo-widget")).toHaveCount(0);
    await expect(page.getByTestId("desktop-headline")).toHaveCount(0);
    await expect(page.getByTestId("widget-calendar")).toHaveCount(0);

    await resetSettings();
    await page.reload();
    await expect(page.getByTestId("desktop-photo-widget")).toBeVisible();
    await expect(page.getByTestId("desktop-headline")).toContainText("Ressane Messioughi");
    await expect(page.getByTestId("widget-calendar")).toBeVisible();
    await expect(page.getByTestId("wallpaper-scene-root")).toHaveAttribute("data-scene", "city-night");
  });

  test("un autre visiteur voit le changement au chargement (réglage global)", async ({ page, browser }) => {
    const panel = await openAppearance(page);
    await setSwitch(panel.getByTestId("appearance-widget-calendar"), false);
    const visitor = await browser.newContext({ viewport: { width: 1440, height: 900 }, storageState: SEEN_STATE });
    const vpage = await visitor.newPage();
    await vpage.goto("/");
    await expect(vpage.getByTestId("desktop")).toBeVisible();
    await expect(vpage.getByTestId("widget-calendar")).toHaveCount(0);
    await visitor.close();
  });
});

import { expect, test, type Locator, type Page } from "@playwright/test";
import { trackErrors } from "./helpers";

/**
 * Q48 (v1.12, F68) — iPhone fidèle : balayage des pages, Spotlight à gauche, Bibliothèque d'apps à droite,
 * Centre de contrôle, grand titre, sheet (detents), retour par le bord et barre d'accueil, barre d'état.
 * Projets : `mobile` (Chromium, Pixel 7) et `mobile-webkit` (WebKit, iPhone 15).
 * Animations neutralisées (reduced-motion) : simples fondus ≤ 220 ms.
 */

async function home(page: Page) {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await expect(page.getByTestId("mobile-home")).toBeVisible();
  const control = page.getByTestId("mobile-page-control");
  await expect(control).toHaveAttribute("aria-valuenow", "1");
  return control;
}

/** Glisser au pointeur (les gestes d'AppScreen écoutent pointerdown/move/up). */
async function drag(page: Page, el: Locator, dx: number, dy: number, fromTop = false) {
  const b = (await el.boundingBox())!;
  const x = b.x + b.width / 2;
  const y = fromTop ? b.y + 2 : b.y + b.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) await page.mouse.move(x + (dx * i) / 8, y + (dy * i) / 8);
  await page.mouse.up();
}

test.describe("iPhone (Q48)", () => {
  test("pages : balayage horizontal, points, Spotlight à gauche, Bibliothèque à droite", async ({ page }) => {
    const errors = trackErrors(page);
    const control = await home(page);
    const grid = page.getByTestId("mobile-grid");
    const max = Number(await control.getAttribute("aria-valuemax"));
    expect(max).toBeGreaterThanOrEqual(2);
    await expect(control).toHaveAttribute("aria-valuetext", new RegExp(`^Page 1 sur ${max - 1}$`));

    // Défilement réel du conteneur (balayage) : position 0 = Spotlight.
    await grid.evaluate((g) => g.scrollTo({ left: 0, behavior: "instant" as ScrollBehavior }));
    await expect(control).toHaveAttribute("aria-valuetext", "Spotlight");
    const inInert = (id: string) => page.getByTestId(id).evaluate((el) => el.closest("[inert]") !== null);
    await expect.poll(() => inInert("mobile-spotlight-page")).toBe(false);
    await expect.poll(() => inInert("mobile-app-library-page")).toBe(true);

    // Dernière position = Bibliothèque d'apps.
    await grid.evaluate((g) => g.scrollTo({ left: g.scrollWidth, behavior: "instant" as ScrollBehavior }));
    await expect(control).toHaveAttribute("aria-valuetext", "Bibliothèque d'apps");
    await expect(control).toHaveAttribute("aria-valuenow", String(max));
    await expect(page.getByTestId("app-library")).toBeVisible();

    // Clavier sur le contrôle de page : ← revient d'une position.
    await control.focus();
    await control.press("ArrowLeft");
    await expect(control).toHaveAttribute("aria-valuenow", String(max - 1));
    await expect.poll(() => grid.evaluate((g) => Math.round(g.scrollLeft / g.clientWidth))).toBe(max - 1);
    expect(errors).toEqual([]);
  });

  test("Spotlight : suggestions, recherche, aucun résultat, ouverture d'une app", async ({ page }) => {
    const control = await home(page);
    await control.focus();
    await control.press("ArrowLeft");
    await expect(control).toHaveAttribute("aria-valuetext", "Spotlight");
    await expect(page.getByTestId("mobile-spotlight-suggestions")).toBeVisible();
    await expect(page.getByTestId("mobile-spotlight-app-cv")).toBeVisible();
    const input = page.getByTestId("mobile-spotlight-input");
    await input.fill("zzzqqqxx");
    await expect(page.getByTestId("mobile-spotlight-empty")).toHaveText(/Aucun résultat/);
    await input.fill("CV");
    await expect(page.getByTestId("mobile-spotlight-results")).toBeVisible();
    await page.getByTestId("mobile-spotlight-result").first().click();
    await expect(page.locator('[data-testid^="mobile-screen-"]')).toBeVisible();
  });

  test("Bibliothèque d'apps : dossiers, recherche en liste, Annuler", async ({ page }) => {
    const control = await home(page);
    await page.getByTestId("mobile-grid").evaluate((g) => g.scrollTo({ left: g.scrollWidth, behavior: "instant" as ScrollBehavior }));
    await expect(control).toHaveAttribute("aria-valuetext", "Bibliothèque d'apps");
    const lib = page.getByTestId("app-library");
    await expect(lib.getByTestId("app-library-folder").first()).toBeVisible();
    await lib.getByTestId("app-library-search").click();
    await expect(lib.getByTestId("app-library-list")).toBeVisible();
    await expect(lib.getByTestId("app-library-row-cv")).toBeVisible();
    await lib.getByTestId("app-library-search").fill("cv");
    await expect(lib.locator('[data-testid^="app-library-row-"]')).not.toHaveCount(0);
    await lib.getByTestId("app-library-cancel").click();
    await expect(lib.getByTestId("app-library-list")).toHaveCount(0);
    await lib.getByTestId("app-library-app-cv").first().click().catch(() => {}); // facultatif : l'app peut être dans « plus »
  });

  test("Centre de contrôle : ouverture, interrupteurs, curseurs, fermeture", async ({ page }) => {
    await home(page);
    await page.getByTestId("control-center-handle").click();
    const cc = page.getByTestId("control-center");
    await expect(cc).toBeVisible();
    for (const id of ["cc-airplane", "cc-cellular", "cc-wifi", "cc-bluetooth", "cc-rotation", "cc-dark-mode", "cc-torch"]) {
      await expect(cc.getByTestId(id)).toHaveAttribute("role", "switch");
    }
    const wifi = cc.getByTestId("cc-wifi");
    const before = await wifi.getAttribute("aria-checked");
    await wifi.click();
    await expect(wifi).toHaveAttribute("aria-checked", before === "true" ? "false" : "true");
    const torch = cc.getByTestId("cc-torch");
    if ((await torch.getAttribute("aria-checked")) !== "true") await torch.click();
    await expect(page.getByTestId("cc-torch-halo")).toBeVisible();

    const bright = cc.getByTestId("cc-brightness");
    await expect(bright).toHaveAttribute("role", "slider");
    const v0 = Number(await bright.getAttribute("aria-valuenow"));
    await bright.focus();
    await bright.press("ArrowDown");
    await expect(bright).toHaveAttribute("aria-valuenow", String(Math.max(0, v0 - 10)));
    await expect.poll(() => page.getByTestId("mobile-home").evaluate((el) => el.style.filter || getComputedStyle(el).filter)).toMatch(/brightness\(/);
    const vol = cc.getByTestId("cc-volume");
    const vv = Number(await vol.getAttribute("aria-valuenow"));
    await vol.focus();
    await vol.press(vv >= 100 ? "ArrowDown" : "ArrowUp");
    await expect(vol).not.toHaveAttribute("aria-valuenow", String(vv));

    await page.keyboard.press("Escape");
    await expect(cc).toHaveCount(0);
    // Réouverture par glissement vers le bas de la poignée, fermeture par glissement vers le haut.
    await drag(page, page.getByTestId("control-center-handle"), 0, 40, true);
    await expect(cc).toBeVisible();
    await drag(page, cc, 0, -200);
    await expect(cc).toHaveCount(0);
  });

  test("écran d'app : grand titre relié, réduit au défilement ; sheet medium/large ; retour par le bord", async ({ page }) => {
    const errors = trackErrors(page);
    await home(page);
    await page.getByTestId("mobile-app-about").click();
    const screen = page.getByTestId("mobile-screen-about");
    await expect(screen).toBeVisible();
    const titleId = await screen.getAttribute("aria-labelledby");
    expect(titleId).toBeTruthy();
    const h1 = page.locator(`h1[id="${titleId}"]`);
    await expect(h1).toBeVisible();
    const size0 = await h1.evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
    expect(size0).toBeGreaterThanOrEqual(32);
    // Défilement du contenu → grand titre replié.
    // (attendre le contenu chargé : À propos est assez long pour défiler)
    await expect.poll(() => screen.evaluate((s) => [...s.querySelectorAll<HTMLElement>("*")].some((el) => el.scrollHeight > el.clientHeight + 100 && /(auto|scroll)/.test(getComputedStyle(el).overflowY)))).toBe(true);
    await screen.evaluate((s) => {
      const sc = [...s.querySelectorAll<HTMLElement>("*")].find((el) => el.scrollHeight > el.clientHeight + 100 && /(auto|scroll)/.test(getComputedStyle(el).overflowY))!;
      sc.scrollTop = 200;
    });
    await expect.poll(async () => {
      const big = page.locator(`h1[id="${titleId}"]`);
      return (await big.count()) === 0 || !(await big.isVisible()) || (await big.evaluate((el) => parseFloat(getComputedStyle(el).fontSize))) < size0;
    }).toBe(true);

    // Sheet « … » : grabber, detent, partage, fermeture.
    await page.getByTestId("mobile-more").click();
    const sheet = page.getByTestId("mobile-app-sheet");
    await expect(sheet).toBeVisible();
    await expect(sheet).toHaveAttribute("data-detent", /^(medium|large)$/);
    await expect(sheet.getByTestId("mobile-app-sheet-grabber")).toBeVisible();
    await expect(sheet.getByTestId("mobile-app-sheet-share")).toBeVisible();
    await expect(sheet.getByTestId("mobile-app-sheet-copy")).toBeVisible();
    await expect(sheet.getByTestId("mobile-app-sheet-quit")).toBeVisible();
    await sheet.getByTestId("mobile-app-sheet-close").click();
    await expect(sheet).toHaveCount(0);
    await expect(screen).toBeVisible();

    // Retour par le bord gauche (glisser vers la droite).
    await drag(page, page.getByTestId("mobile-edge-back"), 300, 0);
    await expect(screen).toHaveCount(0);
    await expect(page.getByTestId("mobile-grid")).toBeVisible();

    // Barre d'accueil : glisser vers le haut ferme l'app.
    await page.getByTestId("mobile-app-about").click();
    await expect(screen).toBeVisible();
    await drag(page, page.getByTestId("mobile-home-indicator"), 0, -250);
    await expect(screen).toHaveCount(0);

    // Sheet « Quitter ».
    await page.getByTestId("mobile-app-about").click();
    await page.getByTestId("mobile-more").click();
    await page.getByTestId("mobile-app-sheet-quit").click();
    await expect(screen).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test("barre d'état : bouton heure + pastille, popover disponibilité / batterie", async ({ page }) => {
    await home(page);
    const btn = page.getByTestId("ios-status-button");
    await expect(btn).toBeVisible();
    await expect(btn.getByTestId("ios-availability-dot")).toBeAttached();
    await btn.click();
    const pop = page.getByTestId("ios-status-popover");
    await expect(pop).toBeVisible();
    await expect(pop).toContainText(/Disponible|Occupé|Absent|Indisponible/);
    // Toucher hors du popover → fermeture.
    await page.touchscreen.tap(200, 500);
    await expect(pop).toHaveCount(0);
  });

  test("barre d'état : popover (role dialog) fermé par Échap (clavier externe)", async ({ page }) => {
    await home(page);
    await page.getByTestId("ios-status-button").click();
    await expect(page.getByTestId("ios-status-popover")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("ios-status-popover")).toHaveCount(0);
  });
});

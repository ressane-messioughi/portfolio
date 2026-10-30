import { expect, test, type Locator, type Page } from "@playwright/test";

/**
 * Accessibilité — parcours au clavier seul (PLAN §8 « Accessibilité », WCAG 2.1.1, 2.4.1, 2.4.3, 2.1.2).
 * Aucun clic souris dans ces tests : uniquement Tab / Maj+Tab / flèches / Entrée / Échap.
 */

const MOD = process.platform === "darwin" ? "Meta" : "Control";

/** Description courte de l'élément actif (pour des messages d'échec lisibles). */
async function activeInfo(page: Page) {
  return page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    if (!el || el === document.body) return { testId: null, tag: "body", name: "", role: null };
    return {
      testId: el.closest("[data-testid]")?.getAttribute("data-testid") ?? null,
      tag: el.tagName.toLowerCase(),
      name: (el.getAttribute("aria-label") ?? el.textContent ?? "").trim().slice(0, 60),
      role: el.getAttribute("role"),
    };
  });
}

/** Vrai si l'élément actif est dans (ou est) le locator. */
async function focusIsWithin(locator: Locator): Promise<boolean> {
  return locator.evaluate((root) => root.contains(document.activeElement));
}

/** Appuie sur Tab jusqu'à ce que `predicate` soit vrai (max `max` fois). */
async function tabUntil(page: Page, predicate: () => Promise<boolean>, max = 80, key = "Tab") {
  for (let i = 0; i < max; i++) {
    if (await predicate()) return true;
    await page.keyboard.press(key);
  }
  return predicate();
}

/**
 * Dock = barre d'outils à tabindex itinérant : Tab entre dans le Dock (un seul arrêt), puis flèches
 * gauche/droite jusqu'à l'élément voulu.
 */
async function focusDockItem(page: Page, id: string): Promise<boolean> {
  const dock = page.getByTestId("dock");
  const item = page.getByTestId(`dock-item-${id}`);
  const isOn = () => item.evaluate((el) => el === document.activeElement || el.contains(document.activeElement));
  if (!(await tabUntil(page, () => focusIsWithin(dock), 80))) return false;
  for (let i = 0; i < 20 && !(await isOn()); i++) await page.keyboard.press("ArrowRight");
  return isOn();
}

async function gotoDesktop(page: Page) {
  await page.goto("/");
  await expect(page.getByTestId("desktop")).toBeVisible();
  await expect(page.getByTestId("dock")).toBeVisible();
  // Point de départ neutre : rien n'a le focus.
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
}

test.describe("Accessibilité — clavier seul (desktop)", () => {
  test("lien d'évitement : premier arrêt de Tab, visible au focus, mène au contenu", async ({ page }) => {
    await gotoDesktop(page);
    await page.keyboard.press("Tab");
    const focused = page.locator(":focus");
    await expect(focused, "le 1er Tab doit atteindre un lien d'évitement").toHaveRole("link");
    await expect(focused).toHaveAccessibleName(/contenu|bureau|aller|passer/i);
    // Visible quand il a le focus (pas seulement lisible par lecteur d'écran).
    const box = await focused.boundingBox();
    expect(box, "lien d'évitement invisible au focus").not.toBeNull();
    expect(box!.width).toBeGreaterThan(10);
    expect(box!.height).toBeGreaterThan(10);

    const href = await focused.getAttribute("href");
    expect(href, "lien d'évitement sans ancre interne").toMatch(/^#./);
    const targetId = href!.slice(1);
    await expect(page.locator(`[id="${targetId}"]`), `cible #${targetId} absente`).toHaveCount(1);

    await page.keyboard.press("Enter");
    // Le focus doit avoir quitté le lien et se trouver sur (ou dans) la cible.
    await expect
      .poll(async () => page.locator(`[id="${targetId}"]`).evaluate((t) => t === document.activeElement || t.contains(document.activeElement)))
      .toBe(true);
  });

  test("barre de menus : Entrée ouvre, flèches naviguent, Échap ferme et rend le focus au titre", async ({ page }) => {
    await gotoDesktop(page);
    const logo = page.getByTestId("menubar-logo");
    const reached = await tabUntil(page, async () => (await activeInfo(page)).testId === "menubar-logo", 40);
    expect(reached, `Tab n'atteint pas le menu logo (actif : ${JSON.stringify(await activeInfo(page))})`).toBe(true);

    await page.keyboard.press("Enter");
    await expect(logo).toHaveAttribute("aria-expanded", "true");
    const menu = page.getByRole("menu").first();
    await expect(menu).toBeVisible();
    // Ouvert au clavier : le focus est sur le 1er élément du menu.
    await expect.poll(async () => (await activeInfo(page)).role).toMatch(/^menuitem/);
    expect(await focusIsWithin(menu)).toBe(true);

    const first = await activeInfo(page);
    await page.keyboard.press("ArrowDown");
    const second = await activeInfo(page);
    expect(second.role).toMatch(/^menuitem/);
    expect(second.name, "ArrowDown n'a pas déplacé le focus").not.toBe(first.name);
    await page.keyboard.press("ArrowUp");
    expect((await activeInfo(page)).name).toBe(first.name);

    // Flèche droite : menu voisin ouvert, l'ancien fermé.
    await page.keyboard.press("ArrowRight");
    await expect(logo).toHaveAttribute("aria-expanded", "false");
    await expect(page.locator('[role="menubar"] [aria-expanded="true"]')).toHaveCount(1);
    await expect(page.getByRole("menu")).toHaveCount(1);
    await page.keyboard.press("ArrowLeft");
    await expect(logo).toHaveAttribute("aria-expanded", "true");

    await page.keyboard.press("Escape");
    await expect(page.getByRole("menu")).toHaveCount(0);
    await expect(logo).toHaveAttribute("aria-expanded", "false");
    await expect(logo).toBeFocused();
  });

  test("barre de menus : Entrée sur un élément l'exécute (À propos ouvre la fenêtre)", async ({ page }) => {
    await gotoDesktop(page);
    await tabUntil(page, async () => (await activeInfo(page)).testId === "menubar-logo", 40);
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("menu-about")).toBeVisible();
    await tabUntil(page, async () => (await activeInfo(page)).testId === "menu-about", 10, "ArrowDown");
    await expect(page.getByTestId("menu-about")).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("window-about")).toBeVisible();
    await expect(page.getByRole("menu")).toHaveCount(0);
  });

  test("Dock : Entrée ouvre l'app, le focus entre dans la fenêtre puis revient au Dock à la fermeture", async ({ page }) => {
    await gotoDesktop(page);
    const dockCv = page.getByTestId("dock-item-cv");
    expect(await focusDockItem(page, "cv"), "Tab + flèches n'atteignent pas l'élément CV du Dock").toBe(true);

    await page.keyboard.press("Enter");
    const win = page.getByTestId("window-cv");
    await expect(win).toBeVisible();
    await expect
      .poll(() => focusIsWithin(win), { message: "le focus n'est pas déplacé dans la fenêtre ouverte" })
      .toBe(true);

    // Tab reste utilisable dans la fenêtre : on atteint le bouton Fermer au clavier.
    const closeBtn = win.getByTestId("window-close");
    const onClose = await tabUntil(page, async () => closeBtn.evaluate((el) => el === document.activeElement), 40, "Shift+Tab");
    expect(onClose, "bouton Fermer inatteignable au clavier").toBe(true);
    await page.keyboard.press("Enter");
    await expect(win).toHaveCount(0);
    await expect
      .poll(() => dockCv.evaluate((el) => el === document.activeElement || el.contains(document.activeElement)), {
        message: "le focus n'est pas rendu à l'élément du Dock à la fermeture",
      })
      .toBe(true);
  });

  test("raccourci de fermeture (⌘W) : focus rendu à l'élément déclencheur", async ({ page }) => {
    await gotoDesktop(page);
    const dockBlog = page.getByTestId("dock-item-blog");
    expect(await focusDockItem(page, "blog"), "Tab + flèches n'atteignent pas l'élément Blog du Dock").toBe(true);
    await page.keyboard.press("Enter");
    const win = page.getByTestId("window-blog");
    await expect(win).toBeVisible();
    await expect.poll(() => focusIsWithin(win)).toBe(true);
    await page.keyboard.press(`${MOD}+w`);
    await expect(win).toHaveCount(0);
    await expect
      .poll(() => dockBlog.evaluate((el) => el === document.activeElement || el.contains(document.activeElement)))
      .toBe(true);
  });

  test("icône du bureau : Entrée ouvre l'app et place le focus dans la fenêtre", async ({ page }) => {
    await gotoDesktop(page);
    const icon = page.getByTestId("desktop-icons").getByRole("button").first();
    await expect(icon).toBeVisible();
    const testId = (await icon.getAttribute("data-testid")) ?? "";
    const reached = await tabUntil(page, async () => icon.evaluate((el) => el === document.activeElement), 80);
    expect(reached, `Tab n'atteint pas l'icône ${testId}`).toBe(true);
    await page.keyboard.press("Enter");
    const win = page.locator('[data-testid^="window-"][role="dialog"]').first();
    await expect(win).toBeVisible();
    await expect.poll(() => focusIsWithin(win), { message: "focus non déplacé dans la fenêtre ouverte" }).toBe(true);
  });

  test("Spotlight : ⌘K ouvre avec le focus dans le champ, Tab reste piégé, Échap ferme et rend le focus", async ({ page }) => {
    await gotoDesktop(page);
    const dockCv = page.getByTestId("dock-item-cv");
    expect(await focusDockItem(page, "cv")).toBe(true);

    await page.keyboard.press(`${MOD}+k`);
    const spotlight = page.getByTestId("spotlight");
    await expect(spotlight).toBeVisible();
    await expect(page.getByTestId("spotlight-input")).toBeFocused();

    for (let i = 0; i < 15; i++) {
      await page.keyboard.press("Tab");
      expect(await focusIsWithin(spotlight), `Tab n°${i + 1} sort de Spotlight : ${JSON.stringify(await activeInfo(page))}`).toBe(true);
    }
    for (let i = 0; i < 15; i++) {
      await page.keyboard.press("Shift+Tab");
      expect(await focusIsWithin(spotlight), `Maj+Tab n°${i + 1} sort de Spotlight : ${JSON.stringify(await activeInfo(page))}`).toBe(true);
    }

    await page.keyboard.press("Escape");
    await expect(spotlight).toHaveCount(0);
    await expect
      .poll(() => dockCv.evaluate((el) => el === document.activeElement || el.contains(document.activeElement)), {
        message: "focus non rendu à l'élément actif avant Spotlight",
      })
      .toBe(true);
  });

  test("Spotlight : flèches + Entrée ouvrent un résultat sans souris", async ({ page }) => {
    await gotoDesktop(page);
    await page.keyboard.press(`${MOD}+k`);
    await expect(page.getByTestId("spotlight-input")).toBeFocused();
    await page.keyboard.type("contact");
    await expect(page.getByTestId("spotlight-result-app-contact")).toBeVisible();
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("window-contact")).toBeVisible();
    await expect(page.getByTestId("spotlight")).toHaveCount(0);
  });

  for (const scenario of [
    { name: "bureau vide", open: null },
    { name: "fenêtre Contact ouverte", open: "contact" },
    { name: "fenêtre Projets ouverte", open: "projects" },
  ] as const) {
    test(`aucun élément interactif inatteignable au clavier (${scenario.name})`, async ({ page }) => {
      await gotoDesktop(page);
      if (scenario.open) {
        await page.goto(`/#/${scenario.open === "projects" ? "projets" : scenario.open}`);
        await expect(page.getByTestId(`window-${scenario.open}`)).toBeVisible();
        await page.waitForLoadState("networkidle");
        await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
      }

      // Marque chaque élément interactif visible, activable et non masqué aux technologies d'assistance.
      const expected = await page.evaluate(() => {
        const selector = 'a[href], button, input:not([type="hidden"]), select, textarea, [tabindex]:not([tabindex="-1"]), [contenteditable="true"]';
        const list: string[] = [];
        document.querySelectorAll<HTMLElement>(selector).forEach((el, i) => {
          if ((el as HTMLButtonElement).disabled) return;
          if (el.closest("[inert], [aria-hidden='true']")) return;
          if (el.getAttribute("tabindex") === "-1") return;
          // Éléments d'un menu (role=menuitem dans role=menu) : navigation par flèches, hors Tab — OK.
          if (el.closest('[role="menu"]')) return;
          const style = getComputedStyle(el);
          if (style.visibility === "hidden" || style.display === "none") return;
          const r = el.getBoundingClientRect();
          if (r.width === 0 || r.height === 0) return;
          // Hors écran (ex. lien d'évitement masqué) : sera vérifié séparément.
          const id = `kbd-${i}`;
          el.setAttribute("data-kbd-check", id);
          list.push(
            `${id}|${el.closest("[data-testid]")?.getAttribute("data-testid") ?? el.tagName}|${(el.getAttribute("aria-label") ?? el.textContent ?? "").trim().slice(0, 40)}`,
          );
        });
        return list;
      });
      expect(expected.length).toBeGreaterThan(5);

      const reached = new Set<string>();
      let previous: string | null = null;
      let loops = 0;
      for (let i = 0; i < expected.length * 2 + 40; i++) {
        await page.keyboard.press("Tab");
        const id = await page.evaluate(() => document.activeElement?.getAttribute("data-kbd-check") ?? null);
        if (id) {
          if (reached.has(id) && id === [...reached][0]) loops++;
          reached.add(id);
        }
        if (loops >= 1) break; // tour complet effectué
        previous = id;
      }
      void previous;
      const missing = expected.filter((e) => !reached.has(e.split("|")[0])).map((e) => e.split("|").slice(1).join(" « ") + " »");
      expect(missing, `éléments interactifs jamais atteints par Tab (${scenario.name})`).toEqual([]);
    });
  }
});

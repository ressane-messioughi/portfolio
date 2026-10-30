import { expect, test, type Locator, type Page } from "@playwright/test";
import { expectNoAxeViolations } from "./a11y-shared";

/**
 * Q41 (fenêtres) — PLAN §1 nonies, F60 : 8 poignées de redimensionnement, tiling (raccourcis Ctrl+Alt, menu Fenêtre, menu du bouton vert),
 * aperçu d'aimantation, zoom au double-clic, Mission Control (F3 / Ctrl+↑), Cmd/Ctrl+` , `cursor: pointer`.
 */

const VW = 1440;
const VH = 900;
const box = async (l: Locator) => (await l.boundingBox())!;
async function openTerminal(page: Page) {
  await page.goto("/#/terminal");
  const win = page.getByTestId("window-terminal");
  await expect(win).toBeVisible();
  await page.waitForTimeout(400); // animation d'ouverture
  return win;
}
async function drag(page: Page, from: { x: number; y: number }, dx: number, dy: number) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + dx / 2, from.y + dy / 2, { steps: 5 });
  await page.mouse.move(from.x + dx, from.y + dy, { steps: 5 });
  await page.mouse.up();
}

test.describe("Redimensionnement : 8 bords", () => {
  for (const [dir, dx, dy, expectW, expectH, expectX, expectY] of [
    ["right", 80, 0, 1, 0, 0, 0],
    ["left", -80, 0, 1, 0, -1, 0],
    ["bottom", 0, 60, 0, 1, 0, 0],
    ["top", 0, -40, 0, 1, 0, -1],
    ["bottom-right", 80, 60, 1, 1, 0, 0],
    ["bottom-left", -80, 60, 1, 1, -1, 0],
    ["top-right", 80, -40, 1, 1, 0, -1],
    ["top-left", -80, -40, 1, 1, -1, -1],
  ] as const) {
    test(`poignée ${dir}`, async ({ page }) => {
      const win = await openTerminal(page);
      const before = await box(win);
      const handle = page.getByTestId(`window-resize-${dir}`).first();
      await expect(handle).toBeAttached();
      const h = await box(handle);
      await drag(page, { x: h.x + h.width / 2, y: h.y + h.height / 2 }, dx, dy);
      const after = await box(win);
      const sign = (v: number) => (Math.abs(v) < 4 ? 0 : Math.sign(v));
      expect(sign(after.width - before.width), "largeur").toBe(expectW);
      expect(sign(after.height - before.height), "hauteur").toBe(expectH);
      expect(sign(after.x - before.x), "x").toBe(expectX);
      expect(sign(after.y - before.y), "y").toBe(expectY);
    });
  }
});

test.describe("Tiling", () => {
  test("Ctrl+Alt+← / → : moitiés ; Ctrl+Alt+F remplit ; Ctrl+Alt+R restaure", async ({ page }) => {
    const win = await openTerminal(page);
    const initial = await box(win);
    await win.getByTestId("window-titlebar").click();
    await page.keyboard.press("Control+Alt+ArrowLeft");
    await page.waitForTimeout(400);
    let b = await box(win);
    expect(b.x).toBeLessThan(20);
    expect(Math.abs(b.width - VW / 2)).toBeLessThan(40);
    await page.keyboard.press("Control+Alt+ArrowRight");
    await page.waitForTimeout(400);
    b = await box(win);
    expect(Math.abs(b.x + b.width - VW)).toBeLessThan(20);
    await page.keyboard.press("Control+Alt+f");
    await page.waitForTimeout(400);
    b = await box(win);
    expect(b.width).toBeGreaterThan(VW - 60);
    await page.keyboard.press("Control+Alt+r");
    await page.waitForTimeout(400);
    b = await box(win);
    expect(Math.abs(b.width - initial.width)).toBeLessThan(10);
  });

  test("quarts (U/I/J/K) et centrer (C)", async ({ page }) => {
    const win = await openTerminal(page);
    await win.getByTestId("window-titlebar").click();
    await page.keyboard.press("Control+Alt+k");
    await page.waitForTimeout(400);
    const b = await box(win);
    expect(Math.abs(b.x + b.width - VW)).toBeLessThan(20);
    expect(b.y).toBeGreaterThan(VH / 3);
    expect(Math.abs(b.width - VW / 2)).toBeLessThan(40);
    await page.keyboard.press("Control+Alt+c");
    await page.waitForTimeout(400);
    const c = await box(win);
    expect(Math.abs(c.x + c.width / 2 - VW / 2)).toBeLessThan(30);
  });

  test("menu du bouton vert (survol 550 ms) : tile-left ; menu Fenêtre : remplir puis restaurer", async ({ page }) => {
    const win = await openTerminal(page);
    await win.getByTestId("window-maximize").hover();
    await expect(page.getByTestId("window-tile-menu")).toBeVisible({ timeout: 3_000 });
    await page.getByTestId("tile-left").click();
    await page.waitForTimeout(400);
    expect((await box(win)).x).toBeLessThan(20);
    const menu = page.getByRole("menuitem", { name: /Fenêtre/ }).or(page.getByRole("button", { name: /^Fenêtre$/ })).first();
    await menu.click();
    await page.getByTestId("menu-item-tile-fill").click();
    await page.waitForTimeout(400);
    expect((await box(win)).width).toBeGreaterThan(VW - 60);
    await menu.click();
    await page.getByTestId("menu-item-tile-restore").click();
    await page.waitForTimeout(400);
    expect((await box(win)).width).toBeLessThan(VW - 100);
  });

  test("glisser contre le bord gauche : aperçu d'aimantation puis moitié gauche", async ({ page }) => {
    const win = await openTerminal(page);
    const t = await box(win.getByTestId("window-titlebar"));
    const start = { x: t.x + t.width / 2, y: t.y + t.height / 2 };
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(2, start.y, { steps: 12 });
    await expect(page.getByTestId("window-snap-preview")).toBeVisible();
    await page.mouse.up();
    await page.waitForTimeout(400);
    const b = await box(win);
    expect(b.x).toBeLessThan(20);
    expect(Math.abs(b.width - VW / 2)).toBeLessThan(40);
  });

  test("double-clic sur la barre de titre : zoom puis retour", async ({ page }) => {
    const win = await openTerminal(page);
    const before = await box(win);
    await win.getByTestId("window-titlebar").dblclick({ position: { x: 200, y: 10 } });
    await page.waitForTimeout(400);
    const zoomed = await box(win);
    expect(zoomed.width * zoomed.height).toBeGreaterThan(before.width * before.height);
    await win.getByTestId("window-titlebar").dblclick({ position: { x: 200, y: 10 } });
    await page.waitForTimeout(400);
    expect(Math.abs((await box(win)).width - before.width)).toBeLessThan(10);
  });
});

test.describe("Mission Control et changement de fenêtre", () => {
  test("F3 : vignettes des fenêtres, flèches + Entrée active la fenêtre ; Échap ferme ; Ctrl+↑ ouvre aussi ; axe", async ({ page }) => {
    await page.goto("/#/terminal");
    await expect(page.getByTestId("window-terminal")).toBeVisible();
    await page.goto("/#/cv");
    await expect(page.getByTestId("window-cv")).toBeVisible();
    await page.keyboard.press("F3");
    const mc = page.getByTestId("mission-control");
    await expect(mc).toBeVisible();
    await expect(page.getByTestId("mission-window-terminal")).toBeVisible();
    await expect(page.getByTestId("mission-window-cv")).toBeVisible();
    await page.emulateMedia({ reducedMotion: "reduce" });
    await expectNoAxeViolations(page, "Mission Control", '[data-testid="mission-control"]');
    await page.keyboard.press("Escape");
    await expect(mc).toHaveCount(0);
    await page.keyboard.press("Control+ArrowUp");
    await expect(mc).toBeVisible();
    // Flèches jusqu'à la vignette du Terminal, puis Entrée (le clic souris sur la vignette expirait : à confirmer séparément).
    const term = page.getByTestId("mission-window-terminal").locator("[data-mission-item]");
    for (let i = 0; i < 4 && !(await term.evaluate((e) => e === document.activeElement)); i++) await page.keyboard.press("ArrowRight");
    if (!(await term.evaluate((e) => e === document.activeElement))) for (let i = 0; i < 4 && !(await term.evaluate((e) => e === document.activeElement)); i++) await page.keyboard.press("ArrowLeft");
    await expect(term).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(mc).toHaveCount(0);
    await expect(page.getByTestId("window-terminal")).toHaveAttribute("data-active", "true");
    // Clic souris sur une vignette (signalé si bloqué)
    await page.keyboard.press("F3");
    await expect(mc).toBeVisible();
    await page.getByTestId("mission-window-cv").locator("[data-mission-item]").click({ timeout: 5_000 });
    await expect(mc).toHaveCount(0);
  });

  test("Cmd/Ctrl+` passe à la fenêtre suivante, Maj revient", async ({ page }) => {
    await page.goto("/#/terminal");
    await expect(page.getByTestId("window-terminal")).toBeVisible();
    await page.goto("/#/cv");
    await expect(page.getByTestId("window-cv")).toHaveAttribute("data-active", "true");
    const mod = process.platform === "darwin" ? "Meta" : "Control";
    await page.keyboard.press(`${mod}+Backquote`);
    await expect(page.getByTestId("window-terminal")).toHaveAttribute("data-active", "true");
    await page.keyboard.press(`${mod}+Shift+Backquote`);
    await expect(page.getByTestId("window-cv")).toHaveAttribute("data-active", "true");
  });
});

test.describe("cursor: pointer", () => {
  test("liens, boutons et éléments cliquables : cursor pointer (Dock, barre de menus, boutons de fenêtre)", async ({ page }) => {
    await openTerminal(page);
    const sel = ['[data-testid="window-maximize"]', '[data-egg-target="menubar:logo"]', "button:visible", "a[href]:visible"];
    for (const s of sel) {
      const el = page.locator(s).first();
      if ((await el.count()) === 0) continue;
      expect(await el.evaluate((e) => getComputedStyle(e).cursor), s).toBe("pointer");
    }
  });
});

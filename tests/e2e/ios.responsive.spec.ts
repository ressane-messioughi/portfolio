import { expect, test, type Page } from "@playwright/test";
import { expectNoAxeViolations } from "./a11y-shared";

/**
 * Responsive iOS / iPadOS (projets iphone-se-320 … ipad-pro-landscape, WebKit) : à chaque taille,
 * aucun débordement horizontal, cibles tactiles ≥ 44 px, axe sans violation, ouverture/fermeture d'une app
 * au toucher et au clavier.
 */

async function home(page: Page) {
  await page.emulateMedia({ reducedMotion: "reduce", colorScheme: "dark" });
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  const mobile = page.getByTestId("mobile-home");
  const desktop = page.getByTestId("desktop");
  await expect(mobile.or(desktop).first()).toBeVisible();
  return (await mobile.count()) > 0 ? ("mobile" as const) : ("desktop" as const);
}

async function expectNoHorizontalOverflow(page: Page, label: string) {
  const r = await page.evaluate(() => {
    const vw = document.documentElement.clientWidth;
    const offenders = [...document.querySelectorAll<HTMLElement>("body *")]
      .filter((el) => {
        const s = getComputedStyle(el);
        if (s.position === "fixed" && s.visibility === "hidden") return false;
        const b = el.getBoundingClientRect();
        return b.width > 0 && b.height > 0 && (b.right > vw + 1 || b.left < -1) && !el.closest("[aria-hidden='true'], [inert]");
      })
      .filter((el) => {
        // Ignore les descendants d'un conteneur qui défile lui-même horizontalement (carrousels).
        for (let p = el.parentElement; p; p = p.parentElement) {
          const s = getComputedStyle(p);
          if (/(auto|scroll|hidden|clip)/.test(s.overflowX) && p.getBoundingClientRect().right <= vw + 1) return false;
        }
        return true;
      })
      .slice(0, 8)
      .map((el) => `${el.tagName.toLowerCase()}[data-testid=${el.closest("[data-testid]")?.getAttribute("data-testid")}] right=${Math.round(el.getBoundingClientRect().right)}`);
    return { scroll: document.documentElement.scrollWidth, vw, offenders };
  });
  expect(r.scroll, `${label} : scrollWidth ${r.scroll} > largeur ${r.vw}`).toBeLessThanOrEqual(r.vw);
  expect(r.offenders, `${label} : éléments hors écran`).toEqual([]);
}

/** Cibles tactiles visibles (boutons, liens hors texte, contrôles) : ≥ 44×44 CSS px (WCAG 2.5.5 / HIG Apple). */
async function expectTouchTargets(page: Page, label: string, scope = "body") {
  const small = await page.evaluate((scopeSel) => {
    const root = document.querySelector(scopeSel) ?? document.body;
    const sel = 'button, a[href], [role="button"], [role="tab"], [role="switch"], [role="menuitem"], input:not([type="hidden"]), select, textarea, summary';
    const out: string[] = [];
    for (const el of root.querySelectorAll<HTMLElement>(sel)) {
      const b = el.getBoundingClientRect();
      if (b.width === 0 || b.height === 0 || el.closest("[aria-hidden='true'], [inert]")) continue;
      if (b.bottom < 0 || b.top > innerHeight) continue;
      // Exception WCAG : lien inline dans une phrase.
      if (el.tagName === "A" && el.parentElement && /^(P|LI|SPAN|DD|TD)$/.test(el.parentElement.tagName) && (el.parentElement.textContent ?? "").trim().length > (el.textContent ?? "").trim().length + 20) continue;
      // Cible effective : l'élément ou son <label> englobant ; une seule mesure (tolérance sous-pixel 0,5 px).
      const h = (el.closest("label") ?? el).getBoundingClientRect();
      if (h.width >= 43.5 && h.height >= 43.5) continue;
      const name = el.getAttribute("aria-label") ?? el.textContent?.trim().slice(0, 30) ?? "";
      out.push(`${el.getAttribute("data-testid") ?? el.tagName.toLowerCase()} « ${name} » ${h.width.toFixed(1)}×${h.height.toFixed(1)}`);
      if (out.length >= 12) break;
    }
    return out;
  }, scope);
  expect(small, `${label} : cibles < 44 px`).toEqual([]);
}

test.describe("Responsive iOS / iPadOS", () => {
  test("accueil : pas de débordement, cibles ≥ 44 px, axe", async ({ page }, info) => {
    const mode = await home(page);
    await expectNoHorizontalOverflow(page, `${info.project.name} accueil (${mode})`);
    await expectTouchTargets(page, `${info.project.name} accueil (${mode})`);
    await expectNoAxeViolations(page, `${info.project.name} accueil`);
  });

  test("chaque app : ouverture au toucher, pas de débordement, cibles ≥ 44 px, axe, fermeture", async ({ page }, info) => {
    const mode = await home(page);
    const failures: string[] = [];
    if (mode === "mobile") {
      const ids = await page.locator('[data-testid^="mobile-app-"]').evaluateAll((els) => els.map((e) => e.getAttribute("data-testid")!.replace("mobile-app-", "")));
      expect(ids.length).toBeGreaterThan(3);
      for (const id of ids) {
        await page.getByTestId(`mobile-app-${id}`).tap();
        const screen = page.getByTestId(`mobile-screen-${id}`);
        await expect(screen).toBeVisible();
        await page.waitForLoadState("networkidle");
        for (const check of [
          () => expectNoHorizontalOverflow(page, `${info.project.name} ${id}`),
          () => expectTouchTargets(page, `${info.project.name} ${id}`, `[data-testid="mobile-screen-${id}"]`),
          () => expectNoAxeViolations(page, `${info.project.name} ${id}`),
        ]) {
          try {
            await check();
          } catch (err) {
            failures.push(String((err as Error).message).slice(0, 1200));
          }
        }
        await page.getByTestId("mobile-back").tap();
        await expect(screen).toHaveCount(0);
      }
    } else {
      // iPad en interface bureau : apps du Dock.
      const docks = await page.locator('[data-testid^="dock-item-"]:not([data-testid$="-badge"])').evaluateAll((els) => els.map((e) => e.getAttribute("data-testid")!.replace("dock-item-", "")));
      expect(docks.length).toBeGreaterThan(3);
      for (const id of docks) {
        await page.getByTestId(`dock-item-${id}`).tap();
        const win = page.getByTestId(`window-${id}`);
        if (!(await win.isVisible().catch(() => false))) continue; // élément du Dock sans fenêtre (lien)
        await page.waitForLoadState("networkidle");
        for (const check of [
          () => expectNoHorizontalOverflow(page, `${info.project.name} ${id}`),
          () => expectTouchTargets(page, `${info.project.name} ${id}`, `[data-testid="window-${id}"]`),
          () => expectNoAxeViolations(page, `${info.project.name} ${id}`),
        ]) {
          try {
            await check();
          } catch (err) {
            failures.push(String((err as Error).message).slice(0, 1200));
          }
        }
        await win.getByTestId("window-close").tap();
        await expect(win).toHaveCount(0);
      }
    }
    expect(failures, `${info.project.name} : apps en défaut`).toEqual([]);
  });

  test("clavier : Entrée ouvre (dialog modal, focus sur le titre, accueil inert), Échap ferme, focus rendu à l'icône", async ({ page }, info) => {
    const mode = await home(page);
    if (mode === "mobile") {
      const homeEl = page.getByTestId("mobile-home");
      const isTablet = (await homeEl.getAttribute("data-device")) === "tablet";
      const [w, h] = [page.viewportSize()!.width, page.viewportSize()!.height];
      expect(await homeEl.getAttribute("data-device"), `${info.project.name}`).toBe(w >= 768 ? "tablet" : "phone");
      expect(await homeEl.getAttribute("data-orientation")).toBe(w > h ? "landscape" : "portrait");
      if (!isTablet && h >= 700 && h > w) await expect(page.getByTestId("mobile-dynamic-island")).toBeVisible();

      const icon = page.getByTestId("mobile-app-projects");
      await icon.focus();
      await page.keyboard.press("Enter");
      const screen = page.getByTestId("mobile-screen-projects");
      await expect(screen).toBeVisible();
      await expect(screen).toHaveAttribute("role", "dialog");
      await expect(screen).toHaveAttribute("aria-modal", "true");
      await expect(screen.locator("h1").first()).toBeFocused();
      expect(await page.evaluate(() => !!document.querySelector('[data-testid="mobile-grid"]')?.closest("[inert]"))).toBe(true);
      await expect(page.getByTestId("mobile-back")).toHaveAccessibleName(/^Accueil, fermer /);
      await page.keyboard.press("Escape");
      await expect(screen).toHaveCount(0);
      await expect(icon).toBeFocused();
    } else {
      await page.getByTestId("desktop-icon-projects").focus();
      await page.keyboard.press("Enter");
      const win = page.getByTestId("window-projects");
      await expect(win).toBeVisible();
      await page.keyboard.press("Escape");
      if ((await win.count()) > 0) await page.keyboard.press("Meta+w");
      await expect(win).toHaveCount(0);
    }
  });

  test("toucher : glisser l'indicateur d'accueil vers le haut ferme l'app ; dossier Jeux", async ({ page }) => {
    const mode = await home(page);
    test.skip(mode !== "mobile", "interface bureau à cette taille");
    await page.getByTestId("mobile-app-about").tap();
    const screen = page.getByTestId("mobile-screen-about");
    await expect(screen).toBeVisible();
    const ind = page.getByTestId("mobile-home-indicator");
    const b = (await ind.boundingBox())!;
    const x = b.x + b.width / 2, y = b.y + b.height / 2;
    await ind.dispatchEvent("pointerdown", { clientX: x, clientY: y, pointerId: 1, pointerType: "touch", isPrimary: true });
    for (let i = 1; i <= 8; i++) await ind.dispatchEvent("pointermove", { clientX: x, clientY: y - i * 30, pointerId: 1, pointerType: "touch", isPrimary: true });
    await ind.dispatchEvent("pointerup", { clientX: x, clientY: y - 240, pointerId: 1, pointerType: "touch", isPrimary: true });
    await expect(screen).toHaveCount(0);

    await page.getByTestId("mobile-app-arcade").tap();
    await expect(page.getByTestId("mobile-screen-arcade")).toBeVisible();
    await expect(page.getByTestId("mobile-app-snake")).toHaveCount(0);
  });
});

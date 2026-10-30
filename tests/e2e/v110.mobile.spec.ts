import { expect, test } from "@playwright/test";
import { expectNoAxeViolations } from "./a11y-shared";

/** Q34 (iOS) — v1.10 : bouton CV et widget Visiteurs sur l'écran d'accueil mobile. */

test("écran d'accueil : bouton « Télécharger le CV (PDF) » (download) et widget Visiteurs ; axe", async ({ page, context }) => {
  await context.addInitScript(() => Object.defineProperty(Navigator.prototype, "webdriver", { get: () => false, configurable: true }));
  await page.goto("/");
  const cv = page.getByTestId("mobile-cv-button");
  await expect(cv).toBeVisible();
  await expect(cv).toHaveText(/Télécharger le CV \(PDF\)/);
  await expect(cv).toHaveAttribute("href", /\.pdf$/);
  const widget = page.getByTestId("mobile-widget-visitors");
  await expect(widget).toBeVisible({ timeout: 15_000 });
  expect((await widget.getAttribute("aria-label")) ?? "").toMatch(/\d/);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expectNoAxeViolations(page, "accueil mobile v1.10");
});

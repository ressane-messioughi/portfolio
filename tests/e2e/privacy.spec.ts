import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { expectNoAxeViolations } from "./a11y-shared";
import { loginAdmin } from "./helpers";

/** Q38 (information + RGPD) et Q35 (a11y) — API v1.10 §6 terdecies, CONTENT §11/§14. */

const WEB = `http://localhost:${process.env.E2E_WEB_PORT ?? "5181"}`;
const UUID_V4 = /[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/;
const OPPOSITION = /opposer|opposition|opt-?out|ne pas (me )?compter|désactiver (le )?suivi|refuser/i;

const asHuman = (context: BrowserContext) =>
  context.addInitScript(() => Object.defineProperty(Navigator.prototype, "webdriver", { get: () => false, configurable: true }));
async function visitId(page: Page) {
  const res = page.waitForResponse((r) => r.url().endsWith("/api/visits") && r.request().method() === "POST", { timeout: 15_000 });
  await page.goto("/");
  return ((await (await res).json()) as { visitId: string }).visitId;
}

test.describe("Notification d'information (1re visite)", () => {
  test.use({ storageState: { cookies: [], origins: [{ origin: WEB, localStorage: [{ name: "boot_seen", value: "1" }] }] } });

  test("notification minimale : titre « Confidentialité », boutons « Plus d'infos » et « OK », aucune case ni consentement ; Plus d'infos → Confidentialité (notification conservée) ; OK mémorise noticeVersion ; axe", async ({ page, context }) => {
    await page.goto("/");
    const notice = page.getByTestId("privacy-notice");
    await expect(notice).toBeVisible();
    await expect(notice).toContainText("Confidentialité");
    await expect(page.getByTestId("privacy-notice-text"), "texte explicatif retiré (version minimale)").toHaveCount(0);
    const buttons = await notice.getByRole("button").allInnerTexts();
    expect(buttons.map((b) => b.trim()), "exactement « Plus d'infos » et « OK »").toEqual(["Plus d'infos", "OK"]);
    await expect(page.getByTestId("privacy-notice-ok")).toHaveText(/^\s*OK\s*$/);
    await expect(notice.locator('input, [role="checkbox"], [role="switch"], select')).toHaveCount(0);
    await expect(notice).not.toContainText(/accepter|refuser|consent/i);
    await expectNoAxeViolations(page, "notification d'information", '[data-testid="privacy-notice"]');
    await page.getByTestId("privacy-notice-more").click();
    await expect(page.getByTestId("privacy-app")).toBeVisible();
    await expect(notice, "notification toujours affichée après « Plus d'infos »").toBeVisible();
    await page.getByTestId("privacy-notice-ok").click();
    await expect(notice).toHaveCount(0);
    expect(await page.evaluate(() => localStorage.getItem("privacy_notice_seen"))).toBe("1");
    await page.reload();
    await expect(page.getByTestId("desktop")).toBeVisible();
    await page.waitForTimeout(800);
    await expect(notice).toHaveCount(0);
    expect(await context.cookies(), "aucun cookie").toEqual([]);
  });
});

test.describe("Page Confidentialité", () => {
  test("responsable, durées réelles, id de session affiché et copiable, droits par e-mail, AUCUN lien ni bouton d'opposition ; axe", async ({ page, context }) => {
    await asHuman(context);
    await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: WEB });
    const id = await visitId(page);
    await page.goto("/#/confidentialite");
    const app = page.getByTestId("privacy-app");
    await expect(app).toBeVisible();
    await expect(app).toContainText("Ressane Messioughi");
    await expect(page.getByTestId("privacy-controller")).toContainText(/Contact/);
    await expect(app).toContainText("13 mois");
    await expect(app).toContainText("30 jours");
    await expect(app).toContainText("90 jours");
    await expect(app).toContainText(/intérêt légitime/i);
    await expect(app).toContainText(/CNIL/);
    await expect(page.getByTestId("privacy-session-id")).toContainText(id);
    await page.getByTestId("privacy-session-copy").click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toContain(id);
    for (const sel of ["a", "button", '[role="switch"]', '[role="checkbox"]', "input[type=checkbox]"]) {
      const texts = await app.locator(sel).allInnerTexts();
      for (const t of texts) expect(t, `${sel} « ${t} »`).not.toMatch(OPPOSITION);
    }
    await expect(app.locator('[role="switch"], input[type=checkbox]')).toHaveCount(0);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await expectNoAxeViolations(page, "Confidentialité", '[data-testid="privacy-app"]');
  });

  test("barre de menus : « Confidentialité… » ouvre la page", async ({ page }) => {
    await page.goto("/");
    await page.locator('[data-egg-target="menubar:logo"]').click();
    await page.getByRole("menuitem", { name: /Confidentialité…/ }).click();
    await expect(page.getByTestId("privacy-app")).toBeVisible();
  });
});

test.describe("Admin > RGPD", () => {
  test("durées, notification, responsable, registre (8 activités) + CSV ; recherche par id → export JSON puis suppression ; axe", async ({ page, context }) => {
    await asHuman(context);
    const id = await visitId(page);
    await page.evaluate(() => localStorage.setItem("probe", "x"));
    const admin = await loginAdmin(page);
    await admin.getByTestId("admin-nav-rgpd").click();
    const section = page.getByTestId("admin-section-rgpd");
    await expect(section).toBeVisible();
    for (const t of ["rgpd-retention", "rgpd-history-retention", "rgpd-replay-enabled", "rgpd-replay-retention", "rgpd-replay-quota", "rgpd-notice-text", "rgpd-controller-name", "rgpd-controller-email", "rgpd-rights"])
      await expect(section.getByTestId(t), t).toBeVisible();
    await expect(section.getByTestId("rgpd-activity")).toHaveCount(8);
    const [csv] = await Promise.all([page.waitForEvent("download"), section.getByTestId("rgpd-register-csv").click()]);
    expect(csv.suggestedFilename()).toBe("registre-traitements.csv");
    await page.emulateMedia({ reducedMotion: "reduce" });
    await expectNoAxeViolations(page, "Admin > RGPD", '[data-testid="admin-section-rgpd"]');

    await section.getByTestId("rgpd-session-id").fill(id);
    const [exp] = await Promise.all([page.waitForEvent("download"), section.getByTestId("rgpd-export").click()]);
    expect(exp.suggestedFilename()).toBe(`session-${id}.json`);
    page.once("dialog", (d) => d.accept());
    const del = page.waitForResponse((r) => r.url().includes(`/api/sessions/${id}`) && r.request().method() === "DELETE");
    await section.getByTestId("rgpd-delete").click();
    await page.getByTestId("confirm-accept").click();
    expect((await del).status()).toBe(200);
    expect(await context.cookies(), "aucun cookie (admin compris)").toEqual([]);
  });
});

import { readFileSync } from "node:fs";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { expectNoAxeViolations } from "./a11y-shared";
import { adminApi, loginAdmin } from "./helpers";

/**
 * Q41 (thèmes + Admin façon Réglages Système) et Q45 (thèmes nommés) — API v1.11 §6 bis `theme`, `savedThemes` :
 * réglages appliqués sans rechargement (attributs/variables de <html>), thèmes nommés (créer, appliquer, renommer, exporter, importer ≤ 64 Ko,
 * rien appliqué avant 200), navigation clavier de l'Admin.
 */

const THEME_DEFAULT = {
  highlightColor: "accent",
  materialOpacity: 0.72,
  materialBlurPx: 30,
  windowRadius: 10,
  shadows: "standard",
  fontScale: 1,
  increaseContrast: false,
  reduceTransparency: false,
  reduceMotion: false,
  dock: { size: 48, magnification: true, magnifiedSize: 80, position: "bottom" },
  menuBar: "translucent",
  trafficLights: "color",
  largeCursor: false,
};

let api: APIRequestContext;
test.beforeAll(async () => {
  api = await adminApi();
});
test.afterEach(async () => {
  await api.patch("/api/settings", { data: { theme: THEME_DEFAULT, savedThemes: [] } });
});
test.afterAll(async () => {
  await api.dispose();
});

async function themePanel(page: Page) {
  await page.goto("/#/admin");
  const open = page.getByTestId("window-admin");
  const admin = (await open.waitFor({ state: "visible", timeout: 3_000 }).then(() => true).catch(() => false)) ? open : await loginAdmin(page); // déjà connecté après reload
  await admin.getByTestId("admin-nav-themes").click();
  return admin;
}
const html = (page: Page) => page.locator("html");
const cssVar = (page: Page, name: string) => page.evaluate((n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim(), name);

test.describe("Thème appliqué au site", () => {
  test("réglages serveur → attributs et variables de <html> (sans rechargement après PATCH depuis l'Admin)", async ({ page }) => {
    await api.patch("/api/settings", {
      data: { theme: { shadows: "strong", menuBar: "opaque", trafficLights: "graphite", highlightColor: "green", increaseContrast: true, reduceTransparency: true, reduceMotion: true, largeCursor: true, windowRadius: 4, fontScale: 1.2, dock: { position: "left" } } },
    });
    await page.goto("/");
    await expect(page.getByTestId("desktop")).toBeVisible();
    const h = html(page);
    await expect(h).toHaveAttribute("data-shadows", "strong");
    await expect(h).toHaveAttribute("data-menubar", "opaque");
    await expect(h).toHaveAttribute("data-traffic", "graphite");
    await expect(h).toHaveAttribute("data-highlight", "green");
    await expect(h).toHaveAttribute("data-dock-position", "left");
    for (const a of ["data-increase-contrast", "data-reduce-transparency", "data-reduce-motion", "data-large-cursor"]) await expect(h).toHaveAttribute(a, /true|^$/);
    expect(await cssVar(page, "--radius-window")).toMatch(/^4(px)?$/);
    expect(Number.parseFloat(await cssVar(page, "--font-scale"))).toBeCloseTo(1.2, 2);
  });

  test("Admin : régler le rayon et le Dock au clavier → <html> mis à jour sans rechargement ; persistance ; axe", async ({ page }) => {
    await themePanel(page);
    await page.evaluate(() => ((window as unknown as { __noReload: number }).__noReload = 1));
    await page.getByTestId("admin-nav-dock").click();
    const saved = page.waitForResponse((r) => r.url().endsWith("/api/settings") && r.request().method() === "PATCH");
    await page.getByTestId("theme-dock-right").click();
    expect((await saved).status()).toBe(200);
    await expect(html(page)).toHaveAttribute("data-dock-position", "right");
    await page.getByTestId("admin-nav-themes").click();
    const radius = page.getByTestId("theme-window-radius");
    await radius.focus();
    const r2 = page.waitForResponse((r) => r.url().endsWith("/api/settings") && r.request().method() === "PATCH");
    await page.keyboard.press("End");
    expect((await r2).status()).toBe(200);
    await expect.poll(() => cssVar(page, "--radius-window")).toMatch(/^20(px)?$/);
    expect(await page.evaluate(() => (window as unknown as { __noReload?: number }).__noReload)).toBe(1);
    const s = await (await api.get("/api/settings")).json();
    expect(s.theme).toMatchObject({ windowRadius: 20, dock: { position: "right" } });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await expectNoAxeViolations(page, "Admin > Thème", '[data-testid="window-admin"]');
  });

  test("theme-reset → valeurs par défaut", async ({ page }) => {
    await api.patch("/api/settings", { data: { theme: { windowRadius: 2, shadows: "none" } } });
    await themePanel(page);
    page.once("dialog", (d) => d.accept());
    await page.getByTestId("theme-reset").click();
    const confirm = page.getByTestId("confirm-accept");
    if (await confirm.isVisible().catch(() => false)) await confirm.click();
    await expect.poll(async () => (await (await api.get("/api/settings")).json()).theme).toEqual(THEME_DEFAULT);
  });
});

test.describe("Thèmes nommés", () => {
  test("créer depuis le thème courant, renommer, appliquer, supprimer", async ({ page }) => {
    await api.patch("/api/settings", { data: { theme: { windowRadius: 16 } } });
    await themePanel(page);
    await page.getByTestId("theme-new-name").fill("Arrondi");
    await page.getByTestId("theme-create").click();
    const item = page.getByTestId("theme-saved-item").filter({ hasText: "Arrondi" });
    await expect(item).toBeVisible();
    await expect.poll(async () => (await (await api.get("/api/settings")).json()).savedThemes).toEqual([{ name: "Arrondi", values: { ...THEME_DEFAULT, windowRadius: 16 } }]);
    await item.getByTestId("theme-rename").click();
    await page.getByTestId("theme-rename-input").fill("Très arrondi");
    await page.getByTestId("theme-rename-input").press("Enter");
    await expect(page.getByTestId("theme-saved-item").filter({ hasText: "Très arrondi" })).toBeVisible();
    await api.patch("/api/settings", { data: { theme: { windowRadius: 0 } } });
    await page.reload();
    await themePanel(page);
    await page.getByTestId("theme-saved-item").filter({ hasText: "Très arrondi" }).getByTestId("theme-apply").click();
    await expect.poll(async () => (await (await api.get("/api/settings")).json()).theme.windowRadius).toBe(16);
    await expect.poll(() => cssVar(page, "--radius-window")).toMatch(/^16(px)?$/);
    page.once("dialog", (d) => d.accept());
    await page.getByTestId("theme-saved-item").filter({ hasText: "Très arrondi" }).getByTestId("theme-delete").click();
    const confirm = page.getByTestId("confirm-accept");
    if (await confirm.isVisible().catch(() => false)) await confirm.click();
    await expect.poll(async () => (await (await api.get("/api/settings")).json()).savedThemes).toEqual([]);
  });

  test("nom en double (casse) refusé", async ({ page }) => {
    await api.patch("/api/settings", { data: { savedThemes: [{ name: "Nuit", values: THEME_DEFAULT }] } });
    await themePanel(page);
    await page.getByTestId("theme-new-name").fill("NUIT");
    await page.getByTestId("theme-create").click();
    await page.waitForTimeout(500);
    expect((await (await api.get("/api/settings")).json()).savedThemes).toHaveLength(1);
  });

  test("exporter un thème (JSON { name, values }) puis l'importer", async ({ page }, info) => {
    await api.patch("/api/settings", { data: { savedThemes: [{ name: "Export", values: { ...THEME_DEFAULT, fontScale: 1.1 } }] } });
    await themePanel(page);
    const [dl] = await Promise.all([page.waitForEvent("download"), page.getByTestId("theme-saved-item").filter({ hasText: "Export" }).getByTestId("theme-export").click()]);
    expect(dl.suggestedFilename()).toMatch(/\.json$/);
    const file = info.outputPath("theme.json");
    await dl.saveAs(file);
    const json = JSON.parse(readFileSync(file, "utf8"));
    expect(json).toEqual({ name: "Export", values: { ...THEME_DEFAULT, fontScale: 1.1 } });
    await api.patch("/api/settings", { data: { savedThemes: [] } });
    await page.reload();
    await themePanel(page);
    const saved = page.waitForResponse((r) => r.url().endsWith("/api/settings") && r.request().method() === "PATCH");
    await page.getByTestId("theme-import-input").setInputFiles({ name: "theme.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify({ ...json, name: "Importé" })) });
    expect((await saved).status()).toBe(200);
    await expect(page.getByTestId("theme-saved-item").filter({ hasText: "Importé" })).toBeVisible();
  });

  test("import refusé : > 64 Ko (aucune requête), valeurs invalides (400, rien appliqué), JSON cassé", async ({ page }) => {
    await themePanel(page);
    const patches: number[] = [];
    page.on("response", (r) => {
      if (r.url().endsWith("/api/settings") && r.request().method() === "PATCH") patches.push(r.status());
    });
    const input = page.getByTestId("theme-import-input");
    await input.setInputFiles({ name: "gros.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify({ name: "Gros", values: THEME_DEFAULT, pad: "x".repeat(70 * 1024) })) });
    await page.waitForTimeout(600);
    expect(patches, "fichier > 64 Ko : aucun PATCH").toEqual([]);
    await input.setInputFiles({ name: "casse.json", mimeType: "application/json", buffer: Buffer.from("{pas du json") });
    await page.waitForTimeout(600);
    expect(patches).toEqual([]);
    await input.setInputFiles({ name: "invalide.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify({ name: "Bad", values: { ...THEME_DEFAULT, windowRadius: 99 } })) });
    await page.waitForTimeout(800);
    expect(patches.every((s) => s === 400)).toBe(true);
    expect((await (await api.get("/api/settings")).json()).savedThemes).toEqual([]);
    expect(await cssVar(page, "--radius-window")).toMatch(/^10(px)?$/);
  });
});

test.describe("Admin façon Réglages Système", () => {
  test("barre latérale au clavier (↑↓ Home End), recherche (Entrée ouvre le 1er résultat, Échap efface), précédent / suivant", async ({ page }) => {
    const admin = await loginAdmin(page);
    const nav = admin.getByTestId("admin-nav");
    const items = nav.locator("[data-admin-nav]");
    await items.first().focus();
    await page.keyboard.press("ArrowDown");
    await expect(items.nth(1)).toBeFocused();
    await page.keyboard.press("End");
    await expect(items.last()).toBeFocused();
    await page.keyboard.press("Home");
    await expect(items.first()).toBeFocused();
    const firstTitle = await admin.getByTestId("admin-pane-title").innerText();
    const search = admin.getByTestId("admin-search");
    await search.fill("indices");
    await search.press("Enter");
    await expect(admin.getByTestId("admin-pane-title")).toContainText(/Indices/i);
    await admin.getByTestId("admin-back").click();
    await expect(admin.getByTestId("admin-pane-title")).toHaveText(firstTitle);
    await admin.getByTestId("admin-forward").click();
    await expect(admin.getByTestId("admin-pane-title")).toContainText(/Indices/i);
    await search.fill("xyz");
    await search.press("Escape");
    await expect(search).toHaveValue("");
  });
});

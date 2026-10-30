import { expect, test, type APIRequestContext } from "@playwright/test";
import { adminApi, loginAdmin, trackErrors, unique } from "./helpers";

/**
 * Q49 (v1.12) — barre de menus et Dock : F71 (disponibilité, batterie, Wi-Fi « connexions », « Redémarrer… »,
 * Admin > Barre de menus, reset du compteur de visiteurs) et F72 (pile Applications du Dock, Corbeille du Dock).
 */

let api: APIRequestContext;
const created: { connections: number[]; pages: number[] } = { connections: [], pages: [] };
const pageSlug = unique("pdock").toLowerCase();
const FIRST = unique("Ada");

test.beforeAll(async () => {
  api = await adminApi();
  const s = await api.patch("/api/settings", {
    data: {
      statusBar: {
        availability: { enabled: true, status: "busy", label: "En mission", details: "Ouvert aux missions freelance", nextSlots: ["Lun. 3 nov. après-midi"], returnDate: "2026-11-15" },
        battery: { enabled: true, level: 42, charging: true, text: "Batterie e2e" },
        wifi: { enabled: true, title: "Réseau e2e" },
      },
    },
  });
  expect(s.status(), await s.text()).toBe(200);
  const c = await api.post("/api/connections", { data: { firstName: FIRST, lastName: "Lovelace", role: "Développeuse", linkedinUrl: "https://www.linkedin.com/in/ada-e2e", signal: 2 } });
  expect(c.status(), await c.text()).toBe(201);
  created.connections.push((await c.json()).id);
  const p = await api.post("/api/pages", { data: { slug: pageSlug, title: "Page du Dock", status: "published", showInDock: true, blocks: [{ id: "b1", type: "paragraph", content: [{ text: "Bonjour" }] }] } });
  expect(p.status(), await p.text()).toBe(201);
  created.pages.push((await p.json()).id);
});
test.afterAll(async () => {
  for (const id of created.connections) await api.delete(`/api/connections/${id}`);
  for (const id of created.pages) await api.delete(`/api/pages/${id}`);
  await api.patch("/api/settings", {
    data: {
      statusBar: {
        availability: { enabled: true, status: "available", label: "Disponible", details: "", nextSlots: [], returnDate: null },
        battery: { enabled: true, level: 100, charging: false, text: "" },
        wifi: { enabled: true, title: "Réseau de Ressane" },
      },
    },
  });
  await api.dispose();
});

test.describe("Barre de menus (F71)", () => {
  test("disponibilité et batterie : infobulle au survol et au focus (role tooltip, aria-describedby)", async ({ page }) => {
    await page.goto("/");
    for (const [id, text] of [["menubar-availability", /En mission/], ["menubar-battery", /42/]] as const) {
      const el = page.getByTestId(id);
      await expect(el).toBeVisible();
      await el.hover();
      const tip = page.getByRole("tooltip");
      await expect(tip).toBeVisible();
      await expect(tip).toContainText(text);
      const tipId = await tip.getAttribute("id");
      expect(tipId).toBeTruthy();
      const owner = page.locator(`[aria-describedby~="${tipId}"]`);
      await expect(owner).toHaveCount(1);
      await page.mouse.move(700, 600);
      await expect(page.getByRole("tooltip")).toHaveCount(0);
      await el.focus();
      await expect(page.getByRole("tooltip")).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(page.getByRole("tooltip")).toHaveCount(0);
    }
    await expect(page.getByRole("tooltip")).toHaveCount(0);
    await page.getByTestId("menubar-availability").hover();
    await expect(page.getByRole("tooltip")).toContainText("Ouvert aux missions freelance");
  });

  test("Wi-Fi : menu, réseau courant, connexions en liens sûrs", async ({ page }) => {
    await page.goto("/");
    const btn = page.getByTestId("menubar-wifi");
    await expect(btn).toHaveAttribute("aria-expanded", "false");
    await btn.click();
    await expect(btn).toHaveAttribute("aria-expanded", "true");
    const menu = page.getByTestId("wifi-menu");
    await expect(menu).toBeVisible();
    await expect(menu.getByTestId("wifi-current")).toContainText("Réseau e2e");
    const link = menu.getByTestId(`wifi-connection-${created.connections[0]}`);
    await expect(link).toBeVisible();
    await expect(link).toContainText(FIRST);
    await expect(link).toHaveAttribute("href", "https://www.linkedin.com/in/ada-e2e");
    await expect(link).toHaveAttribute("target", "_blank");
    const rel = (await link.getAttribute("rel")) ?? "";
    for (const r of ["noopener", "noreferrer", "nofollow"]) expect(rel.split(/\s+/)).toContain(r);
    await page.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);
  });

  test("Redémarrer… : confirmation, fenêtres fermées, boot rejoué sans rechargement", async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto("/#/terminal");
    await expect(page.getByTestId("window-terminal")).toBeVisible();
    await page.evaluate(() => ((window as unknown as { __noReload: number }).__noReload = 1));
    await page.getByTestId("menubar-logo").click();
    await page.getByTestId("menu-restart").click();
    const dialog = page.getByTestId("confirm-dialog");
    await expect(dialog).toBeVisible();
    await page.getByTestId("confirm-cancel").click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByTestId("window-terminal")).toBeVisible();

    await page.getByTestId("menubar-logo").click();
    await page.getByTestId("menu-restart").click();
    await page.getByTestId("confirm-accept").click();
    await expect(page.getByTestId("boot-screen")).toBeVisible();
    await expect(page.getByTestId("window-terminal")).toHaveCount(0);
    expect(await page.evaluate(() => (window as unknown as { __noReload?: number }).__noReload)).toBe(1); // pas de rechargement
    // Boot rejoué en entier (lignes MS-DOS) : « Passer » focalisé, Échap → bureau.
    await expect(page.getByTestId("boot-skip")).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("boot-screen")).toHaveCount(0);
    await expect(page.getByTestId("desktop")).toBeVisible();
    expect(errors).toEqual([]);
  });
});

test.describe("Admin (F71)", () => {
  test("Barre de menus : réglages et connexion créée au formulaire", async ({ page }) => {
    const admin = await loginAdmin(page);
    await admin.getByTestId("admin-nav-barre-de-menus").click();
    const panel = admin.getByTestId("menubar-admin");
    await expect(panel).toBeVisible();
    await expect(panel.getByTestId("availability-label")).toHaveValue("En mission");
    await expect(panel.getByTestId("wifi-title")).toHaveValue("Réseau e2e");
    await panel.getByTestId("battery-text").fill("Batterie modifiée");
    const save = page.waitForResponse((r) => r.url().endsWith("/api/settings") && r.request().method() === "PATCH");
    await panel.getByTestId("menubar-save").click();
    expect((await save).status()).toBe(200);
    expect((await (await api.get("/api/settings")).json()).statusBar.battery.text).toBe("Batterie modifiée");

    const last = unique("Grace");
    await panel.getByTestId("connection-new").click();
    const form = panel.getByTestId("connection-form");
    await form.getByTestId("connection-first-name").fill(last);
    await form.getByTestId("connection-last-name").fill("Hopper");
    await form.getByTestId("connection-linkedin").fill("https://www.linkedin.com/in/grace-e2e");
    const post = page.waitForResponse((r) => r.url().endsWith("/api/connections") && r.request().method() === "POST");
    await form.getByTestId("connection-save").click();
    const res = await post;
    expect(res.status(), await res.text()).toBe(201);
    created.connections.push((await res.json()).id);
    await expect(panel.getByTestId("connection-row").filter({ hasText: last })).toBeVisible();
    // R-59 : aucune saisie d'URL de photo, téléversement seulement.
    await expect(panel.locator('input[type="url"][name*="photo" i]')).toHaveCount(0);
  });

  test("Visites : réinitialiser le compteur (confirmation) → total 0", async ({ page }) => {
    const admin = await loginAdmin(page);
    await admin.getByTestId("admin-nav-visites").click();
    await admin.getByTestId("visits-reset-total").click();
    const dialog = page.getByTestId("confirm-dialog");
    await expect(dialog).toContainText("Réinitialiser le compteur de visiteurs ?");
    await page.getByTestId("confirm-cancel").click();
    await admin.getByTestId("visits-reset-total").click();
    const reset = page.waitForResponse((r) => r.url().endsWith("/api/visits/reset-total"));
    await page.getByTestId("confirm-accept").click();
    const r = await reset;
    expect(r.status()).toBe(200);
    expect(r.request().postDataJSON()).toEqual({ confirm: "RESET" });
    expect((await r.json()).total).toBe(0);
  });
});

test.describe("Dock (F72)", () => {
  test("pile Applications : ouverture, clavier, page du Dock, Échap rend le focus", async ({ page }) => {
    await page.goto("/");
    const btn = page.getByTestId("dock-item-applications");
    await expect(btn).toHaveAttribute("aria-haspopup", "dialog");
    await btn.click();
    await expect(btn).toHaveAttribute("aria-expanded", "true");
    const stack = page.getByTestId("dock-apps-stack");
    await expect(stack).toHaveAttribute("role", "dialog");
    await expect(stack.getByTestId("dock-apps-item-cv")).toBeVisible();
    await expect(stack.getByTestId(`dock-apps-item-page-${pageSlug}`)).toBeVisible();
    const items = stack.locator('[data-testid^="dock-apps-item-"]');
    await expect(items.first()).toBeFocused();
    await page.keyboard.press("ArrowRight");
    await expect(items.nth(1)).toBeFocused();
    await page.keyboard.press("End");
    await expect(items.last()).toBeFocused();
    await page.keyboard.press("Home");
    await expect(items.first()).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(stack).toHaveCount(0);
    await expect(btn).toBeFocused();

    // Clic extérieur ferme ; un élément page ouvre la page.
    await btn.click();
    await expect(stack).toBeVisible();
    await page.mouse.click(700, 400);
    await expect(stack).toHaveCount(0);
    await btn.click();
    await stack.getByTestId(`dock-apps-item-page-${pageSlug}`).click();
    await expect(page).toHaveURL(new RegExp(`#/page/${pageSlug}$`));
    await expect(page.getByTestId("page-title")).toHaveText("Page du Dock");
  });

  test("Corbeille du Dock : ouvre l'app Corbeille", async ({ page }) => {
    await page.goto("/");
    await page.getByTestId("dock-trash").click();
    await expect(page.getByTestId("trash-app")).toBeVisible();
    await expect(page).toHaveURL(/#\/corbeille$/);
  });
});

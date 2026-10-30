import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { expectNoAxeViolations } from "./a11y-shared";
import { adminApi, loginAdmin } from "./helpers";

/**
 * Q34 (visites) + Q35 (chemin critique) — API v1.10 §6 undecies.
 * Playwright pose navigator.webdriver = true (le client n'envoie alors rien) : surchargé à false pour simuler un visiteur.
 */

const DEFERRED = /\/api\/(visits(\/|$|\?)|visits\/summary|easter-eggs(\?|$)|replays\/)/;

async function asHuman(context: BrowserContext) {
  await context.addInitScript(() => Object.defineProperty(Navigator.prototype, "webdriver", { get: () => false, configurable: true }));
}
function apiLog(page: Page) {
  const log: { url: string; method: string; t: number; body: string | null }[] = [];
  page.on("request", (r) => {
    const u = new URL(r.url());
    if (u.pathname.startsWith("/api/")) log.push({ url: u.pathname + u.search, method: r.method(), t: Date.now(), body: r.postData() });
  });
  return log;
}

test.describe("Beacon de visite", () => {
  test("un POST /api/visits par chargement, après l'affichage du bureau ; corps conforme ; aucun cookie déposé", async ({ page, context }) => {
    await asHuman(context);
    const log = apiLog(page);
    await page.goto("/#/projets");
    await expect(page.getByTestId("desktop")).toBeVisible();
    await expect.poll(() => log.filter((l) => l.method === "POST" && l.url === "/api/visits").length, { timeout: 15_000 }).toBe(1);
    const post = log.find((l) => l.method === "POST" && l.url === "/api/visits")!;
    const body = JSON.parse(post.body ?? "{}");
    expect(Object.keys(body).sort()).toEqual(["lang", "layout", "path", "referrer"]);
    expect(body).toMatchObject({ path: "#/projets", layout: "desktop" });
    await page.waitForTimeout(1_500);
    expect(log.filter((l) => l.method === "POST" && l.url === "/api/visits"), "une seule fois par chargement").toHaveLength(1);
    expect(await context.cookies(), "aucun cookie").toEqual([]);
  });

  test("fin de visite : sendBeacon /end à pagehide / onglet masqué", async ({ page, context }) => {
    await asHuman(context);
    const log = apiLog(page);
    await page.goto("/");
    await expect.poll(() => log.some((l) => l.url === "/api/visits"), { timeout: 15_000 }).toBe(true);
    await page.evaluate(() => {
      Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
      document.dispatchEvent(new Event("visibilitychange"));
      window.dispatchEvent(new PageTransitionEvent("pagehide"));
    });
    await expect.poll(() => log.some((l) => /^\/api\/visits\/[0-9a-f-]{36}\/end$/.test(l.url)), { timeout: 5_000 }).toBe(true);
  });

  test("navigator.webdriver (robot) → aucun beacon", async ({ page }) => {
    const log = apiLog(page);
    await page.goto("/");
    await expect(page.getByTestId("desktop")).toBeVisible();
    await page.waitForTimeout(3_000);
    expect(log.filter((l) => l.url.startsWith("/api/visits") && l.method === "POST")).toEqual([]);
  });

  test("session admin active → aucun beacon de visite ; Sec-GPC n'est pas une opposition (décision utilisateur)", async ({ page, context }) => {
    await asHuman(context);
    await loginAdmin(page);
    const log = apiLog(page);
    await page.goto("/");
    await expect(page.getByTestId("desktop")).toBeVisible();
    await page.waitForTimeout(3_000);
    expect(log.filter((l) => l.url.startsWith("/api/visits") && l.method === "POST")).toEqual([]);
  });

  test("Q35 : aucune requête différée (visites, eggs, summary, replay) avant le rendu du bureau (horloge de la page)", async ({ page, context }) => {
    await asHuman(context);
    await page.addInitScript(() => {
      const obs = new MutationObserver(() => {
        if (document.querySelector('[data-testid="desktop"]')) {
          (window as unknown as { __shownAt: number }).__shownAt = performance.now();
          obs.disconnect();
        }
      });
      obs.observe(document, { childList: true, subtree: true });
    });
    await page.goto("/");
    await expect(page.getByTestId("desktop")).toBeVisible();
    await page.waitForLoadState("networkidle");
    const r = await page.evaluate(() => ({
      shownAt: (window as unknown as { __shownAt?: number }).__shownAt ?? -1,
      res: performance.getEntriesByType("resource").map((e) => ({ name: new URL(e.name).pathname + new URL(e.name).search, start: e.startTime })),
    }));
    expect(r.shownAt).toBeGreaterThan(0);
    const deferred = r.res.filter((e) => DEFERRED.test(e.name));
    expect(deferred.length, "les requêtes différées ont bien lieu").toBeGreaterThan(0);
    expect(deferred.filter((e) => e.start < r.shownAt), `requêtes v1.10 avant le bureau (rendu à ${Math.round(r.shownAt)} ms)`).toEqual([]);
  });
});

test.describe("Widget « Visiteurs »", () => {
  test("bureau : total en grand, « aujourd'hui », aria-label complet ; une seule requête summary (pas de polling) ; axe", async ({ page, context }) => {
    await asHuman(context);
    const log = apiLog(page);
    await page.goto("/");
    const widget = page.getByTestId("widget-visitors");
    await expect(widget).toBeVisible({ timeout: 15_000 });
    await expect(widget).toHaveAttribute("role", "img");
    const label = (await widget.getAttribute("aria-label")) ?? "";
    expect(label).toMatch(/\d/);
    expect(label.toLowerCase()).toMatch(/visit/);
    expect(label.toLowerCase()).toMatch(/aujourd/);
    await expect(page.getByTestId("desktop-item-widget:visitors")).toBeVisible();
    await page.waitForTimeout(1_000);
    const n = log.filter((l) => l.url.startsWith("/api/visits/summary")).length;
    expect(n, "une requête au montage (2 au plus en dev : StrictMode monte deux fois)").toBeLessThanOrEqual(2);
    await page.waitForTimeout(5_000);
    expect(log.filter((l) => l.url.startsWith("/api/visits/summary")), "pas de polling").toHaveLength(n);
    await expectNoAxeViolations(page, "widget Visiteurs", '[data-testid="desktop-item-widget:visitors"]');
  });

  test("réglages : showToday=false masque « aujourd'hui » ; enabled=false ou analytics.enabled=false → widget absent", async ({ page, context }) => {
    await asHuman(context);
    const api = await adminApi();
    try {
      await api.patch("/api/settings", { data: { visitorWidget: { showToday: false } } });
      await page.goto("/");
      const widget = page.getByTestId("widget-visitors");
      await expect(widget).toBeVisible({ timeout: 15_000 });
      await expect(widget).not.toContainText(/aujourd/i);
      await api.patch("/api/settings", { data: { visitorWidget: { showToday: true, enabled: false } } });
      await page.goto("/");
      await page.waitForLoadState("networkidle");
      await expect(widget).toHaveCount(0);
      await api.patch("/api/settings", { data: { visitorWidget: { enabled: true }, analytics: { enabled: false } } });
      await page.goto("/");
      await page.waitForLoadState("networkidle");
      await expect(widget).toHaveCount(0);
    } finally {
      await api.patch("/api/settings", { data: { visitorWidget: { enabled: true, ios: true, showToday: true }, analytics: { enabled: true } } });
      await api.dispose();
    }
  });
});

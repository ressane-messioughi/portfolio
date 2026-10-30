import { expect, test, type APIRequestContext, type BrowserContext, type Page } from "@playwright/test";
import { adminApi, unique } from "./helpers";

/**
 * Q45 (GPS) + Q40 (indices → egg `fibonacci`) — API v1.11 §6 quattuordecies :
 * Terminal : `45.764, 4.8357` ; `45.764 4.8357` ; `geo 45.764 4.8357` ; DMS → « Vol vers … » + Terre + egg `geo` ; invalide → « coordonnées invalides ».
 * Indices : glyphes discrets (hint-spot-<location>), activation → texte + trouvé (fib_found) ; tous trouvés → egg `fibonacci`.
 */

const PNG_1PX = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
async function mockMaps(context: BrowserContext) {
  await context.route(/^https:\/\/tiles\.openfreemap\.org\//, (route) => {
    const url = route.request().url();
    if (/\/planet\/?$/.test(url)) return route.fulfill({ json: { tilejson: "3.0.0", tiles: ["https://tiles.openfreemap.org/planet/{z}/{x}/{y}.pbf"], minzoom: 0, maxzoom: 14, vector_layers: [] } });
    if (url.endsWith(".json")) return route.fulfill({ json: {} });
    if (url.endsWith(".png")) return route.fulfill({ contentType: "image/png", body: PNG_1PX });
    return route.fulfill({ status: 204, body: "" });
  });
  await context.route(/^https:\/\/gibs\.earthdata\.nasa\.gov\//, (route) => route.fulfill({ contentType: "image/png", body: PNG_1PX }));
  await context.route(/^https:\/\/(tiles\.maps\.eox\.at|elevation-tiles-prod\.s3\.amazonaws\.com)\//, (route) => route.fulfill({ contentType: "image/png", body: PNG_1PX })); // v1.12 (A8)
}

let api: APIRequestContext;
const eggs: number[] = [];
const hints: number[] = [];
test.beforeAll(async () => {
  api = await adminApi();
});
test.afterAll(async () => {
  for (const id of eggs) await api.delete(`/api/easter-eggs/${id}`);
  for (const id of hints) await api.delete(`/api/hints/${id}`);
  await api.dispose();
});

async function terminal(page: Page) {
  await page.goto("/#/terminal");
  const input = page.getByTestId("terminal-input");
  await expect(input).toBeVisible();
  return async (cmd: string) => {
    const n = await page.getByTestId("terminal-entry").count();
    await input.fill(cmd);
    await input.press("Enter");
    await expect.poll(() => page.getByTestId("terminal-entry").count()).toBeGreaterThan(n);
    return (await page.getByTestId("terminal-entry").allInnerTexts()).slice(n).join("\n");
  };
}

test.describe("GPS dans le Terminal", () => {
  for (const [label, cmd, lat, lng] of [
    ["décimal avec virgule", "45.764, 4.8357", 45.764, 4.8357],
    ["décimal avec espace", "45.764 4.8357", 45.764, 4.8357],
    ["commande geo", "geo 45.764 4.8357", 45.764, 4.8357],
    ["DMS (° ' \")", `45°45'50"N 4°50'9"E`, 45.76389, 4.83583],
    ["DMS (′ ″, sud-ouest)", "33°51′24″S 151°12′55″W", -33.85667, -151.21528],
  ] as const) {
    test(`${label} → « Vol vers … », Terre ouverte au point`, async ({ page, context }) => {
      await mockMaps(context);
      const run = await terminal(page);
      const out = await run(cmd);
      expect(out).toContain(`Vol vers ${lat.toFixed(5)}, ${lng.toFixed(5)}…`);
      const canvas = page.getByTestId("earth-canvas");
      await expect(canvas).toBeVisible({ timeout: 20_000 });
      await expect.poll(async () => Number(await canvas.getAttribute("data-lat")), { timeout: 20_000 }).toBeCloseTo(lat, 1);
      await expect.poll(async () => Number(await canvas.getAttribute("data-lng")), { timeout: 20_000 }).toBeCloseTo(lng, 1);
    });
  }

  test("coordonnées hors bornes ou malformées → « coordonnées invalides », Terre non ouverte", async ({ page }) => {
    const run = await terminal(page);
    for (const cmd of ["95, 10", "45.764, 190", "geo 45.764", `91°00'00"N 4°00'00"E`]) expect(await run(cmd), cmd).toContain("coordonnées invalides");
    await expect(page.getByTestId("window-earth")).toHaveCount(0);
  });

  test("saisie > 200 caractères ou pathologique : réponse rapide, pas de blocage", async ({ page }) => {
    const run = await terminal(page);
    const t0 = Date.now();
    const out = await run(`${"4".repeat(150)}°${"5".repeat(60)}'`);
    expect(Date.now() - t0).toBeLessThan(3_000);
    expect(out).not.toContain("Vol vers");
  });

  test("egg `geo` déclenché par un vol GPS (moveend dans le cercle, zoom suffisant)", async ({ page, context }) => {
    await mockMaps(context);
    const title = unique("Geo GPS");
    const r = await api.post("/api/easter-eggs", {
      data: { name: title, trigger: { type: "geo", lat: 45.764, lng: 4.8357, radiusKm: 5, minZoom: 5, app: "any" }, steps: [{ action: { type: "notify", title, body: "", iconUrl: null, durationMs: 5000 }, delayMs: 0 }] },
    });
    expect(r.status(), await r.text()).toBe(201);
    eggs.push((await r.json()).id);
    const run = await terminal(page);
    await run("45.764, 4.8357");
    await expect(page.getByTestId("toast-info").filter({ hasText: title })).toBeVisible({ timeout: 25_000 });
  });
});

test.describe("Indices Fibonacci", () => {
  test("glyphes discrets (valeur, aria-label), activation → texte + trouvé (fib_found), progression ; tous trouvés → egg fibonacci ; barre de menus jamais", async ({ page }) => {
    const ta = unique("Indice bureau");
    const tb = unique("Indice fond");
    for (const [index, value, location, text] of [
      [28, 1, "desktop", ta],
      [29, 2, "wallpaper", tb],
    ] as const) {
      const res = await api.post("/api/hints", { data: { index, value, location, text, published: true } });
      expect(res.status(), await res.text()).toBe(201);
      hints.push((await res.json()).id);
    }
    const old = ((await (await api.get("/api/easter-eggs?status=all")).json()).items as Array<{ id: number; trigger: { type: string } }>).find((e) => e.trigger.type === "fibonacci");
    if (old) await api.delete(`/api/easter-eggs/${old.id}`);
    const done = unique("Suite complète");
    const e = await api.post("/api/easter-eggs", { data: { name: done, trigger: { type: "fibonacci" }, steps: [{ action: { type: "notify", title: done, body: "", iconUrl: null, durationMs: 5000 }, delayMs: 0 }] } });
    expect(e.status(), await e.text()).toBe(201);
    eggs.push((await e.json()).id);

    await page.goto("/");
    await expect(page.getByTestId("desktop")).toBeVisible();
    await page.waitForLoadState("networkidle");
    await expect(page.locator('[data-testid="hint-spot-menubar"]')).toHaveCount(0);
    const a = page.getByTestId("hint-spot-desktop").getByTestId("hint-glyph");
    const b = page.getByTestId("hint-spot-wallpaper").getByTestId("hint-glyph");
    await expect(a).toHaveAttribute("aria-label", /Indice caché : 1/);
    await expect(a).toHaveAttribute("data-found", "false");
    await a.focus();
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("hint-popover")).toContainText(ta);
    await expect(a).toHaveAttribute("data-found", "true");
    await expect(page.getByTestId("toast-info").filter({ hasText: done })).toHaveCount(0);
    await page.keyboard.press("Escape");
    await b.click();
    await expect(page.getByTestId("hint-popover")).toContainText(tb);
    await expect(page.getByTestId("toast-info").filter({ hasText: done })).toBeVisible({ timeout: 10_000 });
    const found = await page.evaluate(() => localStorage.getItem("fib_found"));
    for (const id of hints) expect(found).toContain(String(id));
    await page.reload();
    await expect(page.getByTestId("hint-spot-desktop").getByTestId("hint-glyph")).toHaveAttribute("data-found", "true");
  });

  test("indice `terminal` : jamais affiché spontanément, révélé par une commande cachée (action hint)", async ({ page }) => {
    const text = unique("Indice terminal");
    const h = await api.post("/api/hints", { data: { index: 27, value: 3, location: "terminal", text, published: true } });
    expect(h.status(), await h.text()).toBe(201);
    const id = (await h.json()).id;
    hints.push(id);
    const name = `fibo-${Math.random().toString(36).slice(2, 7)}`;
    const c = await api.post("/api/terminal/commands", { data: { name, hidden: true, action: { type: "hint", hintId: id } } });
    expect(c.status(), await c.text()).toBe(201);
    try {
      const run = await terminal(page);
      await expect(page.getByTestId("terminal-app")).not.toContainText(text);
      expect(await run(name)).toContain(text);
    } finally {
      await api.delete(`/api/terminal/commands/${(await c.json()).id}`);
    }
  });
});

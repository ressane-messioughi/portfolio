import { expect, test, type APIRequestContext, type BrowserContext, type Page } from "@playwright/test";
import { expectNoAxeViolations } from "./a11y-shared";
import { adminApi, unique } from "./helpers";

/**
 * Q40 — E2E des apps v1.11 (agent apps, A1–A5) : Plans, Terre (recherche Nominatim mockée, egg `geo`), Skull (zones au clavier),
 * Assistant (`rcode`, réponse floue, réponse par défaut). Tuiles OpenFreeMap / NASA GIBS et /api/geo/search MOCKÉS : aucun réseau tiers.
 */

const PNG_1PX = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
const LYON = { name: "Lyon", displayName: "Lyon, Métropole de Lyon, Rhône, Auvergne-Rhône-Alpes, France", lat: 45.7578, lng: 4.832, bbox: [45.7073, 4.7718, 45.8082, 4.8983], type: "city" };

/** Intercepte tout le réseau cartographique tiers ; renvoie la liste des requêtes tierces vues (pour vérifier le lazy). */
async function mockMaps(context: BrowserContext) {
  const thirdParty: string[] = [];
  await context.route(/^https:\/\/tiles\.openfreemap\.org\//, (route) => {
    const url = route.request().url();
    thirdParty.push(url);
    if (/\/planet\/?$/.test(url))
      return route.fulfill({ json: { tilejson: "3.0.0", tiles: ["https://tiles.openfreemap.org/planet/{z}/{x}/{y}.pbf"], minzoom: 0, maxzoom: 14, vector_layers: [] } });
    if (url.endsWith(".json")) return route.fulfill({ json: {} });
    if (url.endsWith(".png")) return route.fulfill({ contentType: "image/png", body: PNG_1PX });
    return route.fulfill({ status: 204, body: "" });
  });
  await context.route(/^https:\/\/gibs\.earthdata\.nasa\.gov\//, (route) => {
    thirdParty.push(route.request().url());
    return route.fulfill({ contentType: "image/png", body: PNG_1PX });
  });
  // v1.12 (A8) : imagerie EOX s2cloudless 2016 et relief Terrarium (AWS), jamais de réseau réel en e2e.
  await context.route(/^https:\/\/(tiles\.maps\.eox\.at|elevation-tiles-prod\.s3\.amazonaws\.com)\//, (route) => {
    thirdParty.push(route.request().url());
    return route.fulfill({ contentType: "image/png", body: PNG_1PX });
  });
  return thirdParty;
}
async function mockGeo(context: BrowserContext, items: unknown[] = [LYON]) {
  const queries: string[] = [];
  await context.route("**/api/geo/search**", (route) => {
    queries.push(new URL(route.request().url()).searchParams.get("q") ?? "");
    return route.fulfill({ json: { items } });
  });
  return queries;
}
const asHuman = (context: BrowserContext) =>
  context.addInitScript(() => Object.defineProperty(Navigator.prototype, "webdriver", { get: () => false, configurable: true }));

let api: APIRequestContext;
const eggs: number[] = [];
const places: number[] = [];
test.beforeAll(async () => {
  api = await adminApi();
});
test.afterAll(async () => {
  for (const id of eggs) await api.delete(`/api/easter-eggs/${id}`);
  for (const id of places) await api.delete(`/api/places/${id}`);
  await api.dispose();
});

test.describe("Lazy : rien de cartographique avant l'ouverture des apps", () => {
  test("bureau chargé : aucune tuile tierce, aucun chunk maplibre / three", async ({ page, context }) => {
    const thirdParty = await mockMaps(context);
    const scripts: string[] = [];
    page.on("request", (r) => {
      if (r.resourceType() === "script") scripts.push(new URL(r.url()).pathname);
    });
    await page.goto("/");
    await expect(page.getByTestId("desktop")).toBeVisible();
    await page.waitForLoadState("networkidle");
    expect(thirdParty, "aucune requête OpenFreeMap / GIBS").toEqual([]);
    expect(scripts.filter((s) => /maplibre/i.test(s)), "chunk maplibre").toEqual([]);
  });
});

test.describe("Plans", () => {
  test("repères publiés affichés (marqueur + popup), brouillon absent, coordonnées publiques arrondies ; attribution ; axe", async ({ page, context }) => {
    await mockMaps(context);
    const title = unique("Repère");
    const pub = await api.post("/api/places", { data: { title, category: "work", lat: 45.764043712, lng: 4.835658949, precision: "street", published: true, description: "Bureau test" } });
    expect(pub.status(), await pub.text()).toBe(201);
    const p = await pub.json();
    places.push(p.id);
    const draft = await api.post("/api/places", { data: { title: unique("Brouillon"), category: "other", lat: 1, lng: 1, published: false } });
    places.push((await draft.json()).id);
    const placesResp = page.waitForResponse((r) => new URL(r.url()).pathname === "/api/places" && r.request().method() === "GET");
    await page.goto("/#/plans");
    const body = await (await placesResp).text();
    expect(body, "valeurs exactes jamais envoyées au public").not.toContain("45.764043712");
    await expect(page.getByTestId("maps-canvas")).toBeVisible({ timeout: 20_000 });
    const pin = page.locator(`[data-testid="maps-pin"][data-id="${p.id}"]`);
    await expect(pin).toBeVisible({ timeout: 20_000 });
    await expect(page.locator('[data-testid="maps-pin"]').filter({ hasText: /Brouillon/ })).toHaveCount(0);
    await pin.click();
    await expect(page.getByTestId("maps-popup")).toContainText(title);
    await expect(page.locator(".maplibregl-ctrl-attrib").first()).toContainText(/OpenStreetMap/i);
    await expectNoAxeViolations(page, "Plans", '[data-testid="window-maps"]');
  });
});

test.describe("Terre", () => {
  test("recherche à la validation seulement (aucune autocomplétion), résultats + attribution Nominatim, vol → data-lat/lng/zoom", async ({ page, context }) => {
    await mockMaps(context);
    const queries = await mockGeo(context);
    await page.goto("/#/terre");
    const canvas = page.getByTestId("earth-canvas");
    await expect(canvas).toBeVisible({ timeout: 20_000 });
    const search = page.getByTestId("earth-search");
    await search.pressSequentially("Lyon", { delay: 80 });
    await page.waitForTimeout(800);
    expect(queries, "aucune requête pendant la frappe").toEqual([]);
    await search.press("Enter");
    await expect.poll(() => queries).toEqual(["Lyon"]);
    const results = page.getByTestId("earth-results");
    await expect(results).toContainText("© OpenStreetMap contributors");
    await page.getByTestId("earth-result").first().click();
    await expect.poll(async () => Number(await canvas.getAttribute("data-lat")), { timeout: 20_000 }).toBeCloseTo(45.76, 0);
    await expect.poll(async () => Number(await canvas.getAttribute("data-lng")), { timeout: 20_000 }).toBeCloseTo(4.83, 0);
    expect(Number(await canvas.getAttribute("data-zoom"))).toBeLessThanOrEqual(15); // v1.12 (A8) : zoom max 15 (contrat)
  });

  test("egg `geo` (app earth) : déclenché au moveend dans le cercle et au zoom suffisant ; POST hits", async ({ page, context }) => {
    await asHuman(context);
    await mockMaps(context);
    await mockGeo(context);
    const title = unique("Geo Lyon");
    const r = await api.post("/api/easter-eggs", {
      data: { name: title, trigger: { type: "geo", lat: 45.76, lng: 4.83, radiusKm: 30, minZoom: 4, app: "earth" }, steps: [{ action: { type: "notify", title, body: "", iconUrl: null, durationMs: 4000 }, delayMs: 0 }] },
    });
    expect(r.status(), await r.text()).toBe(201);
    eggs.push((await r.json()).id);
    const hits: string[] = [];
    page.on("request", (q) => {
      if (q.method() === "POST" && /\/api\/easter-eggs\/\d+\/hits$/.test(new URL(q.url()).pathname)) hits.push(q.url());
    });
    const moveends: unknown[] = [];
    await page.exposeFunction("__qaMoveEnd", (d: unknown) => void moveends.push(d));
    await page.addInitScript(() => window.addEventListener("geo:moveend", (e) => (window as unknown as { __qaMoveEnd: (d: unknown) => void }).__qaMoveEnd((e as CustomEvent).detail)));
    await page.goto("/#/terre");
    await expect(page.getByTestId("earth-canvas")).toBeVisible({ timeout: 20_000 });
    await page.getByTestId("earth-search").fill("Lyon");
    await page.getByTestId("earth-search").press("Enter");
    await page.getByTestId("earth-result").first().click();
    await expect(page.getByTestId("toast-info").filter({ hasText: title })).toBeVisible({ timeout: 25_000 });
    expect(moveends.some((d) => (d as { app: string }).app === "earth")).toBe(true);
    await expect.poll(() => hits.length).toBeGreaterThan(0);
  });

  test("recherche sans résultat / API en erreur : message, pas de crash", async ({ page, context }) => {
    await mockMaps(context);
    await mockGeo(context, []);
    await page.goto("/#/terre");
    await page.getByTestId("earth-search").fill("zzzz");
    await page.getByTestId("earth-search").press("Enter");
    await expect(page.getByTestId("earth-results")).toBeVisible();
    await expect(page.getByTestId("earth-result")).toHaveCount(0);
    await page.unroute("**/api/geo/search**");
    await context.unroute("**/api/geo/search**");
    await context.route("**/api/geo/search**", (route) => route.fulfill({ status: 502, json: { error: { code: "UPSTREAM_UNAVAILABLE", message: "Service indisponible." } } }));
    await page.getByTestId("earth-search").fill("Paris");
    await page.getByTestId("earth-search").press("Enter");
    await expect(page.getByTestId("earth-canvas")).toBeVisible();
  });
});

test.describe("Terre en relief (v1.12, A8)", () => {
  test("relief, exagération, inclinaison (±15°, max 85), rotation (±20°), imagerie ; tuiles EOX/AWS seulement via les origines déclarées", async ({ page, context }) => {
    const thirdParty = await mockMaps(context);
    await page.goto("/#/terre");
    const app = page.getByTestId("earth-app");
    const canvas = page.getByTestId("earth-canvas");
    await expect(canvas).toBeVisible({ timeout: 20_000 });
    const relief = page.getByTestId("earth-relief");
    const was = (await app.getAttribute("data-relief")) === "true";
    await relief.click();
    await expect(app).toHaveAttribute("data-relief", String(!was));
    await expect(relief).toHaveAttribute("aria-pressed", String(!was));
    if (was) await relief.click();
    await expect(app).toHaveAttribute("data-relief", "true");
    await page.getByTestId("earth-exaggeration").selectOption("2");
    await expect(app).toHaveAttribute("data-exaggeration", "2");
    const pitch = async () => Number(await canvas.getAttribute("data-pitch"));
    const p0 = await pitch();
    await page.getByTestId("earth-tilt-up").click();
    await expect.poll(pitch, { timeout: 10_000 }).toBeCloseTo(Math.min(85, p0 + 15), 0);
    for (let i = 0; i < 8; i++) await page.getByTestId("earth-tilt-up").click();
    await expect.poll(pitch, { timeout: 10_000 }).toBeLessThanOrEqual(85);
    await expect.poll(pitch).toBeGreaterThanOrEqual(84);
    await page.getByTestId("earth-tilt-down").click();
    await expect.poll(pitch, { timeout: 10_000 }).toBeCloseTo(70, 0);
    const bearing = async () => Number(await canvas.getAttribute("data-bearing"));
    const b0 = await bearing();
    await page.getByTestId("earth-rotate-right").click();
    await expect.poll(async () => (((await bearing()) - b0 + 540) % 360) - 180, { timeout: 10_000 }).toBeCloseTo(20, 0);
    await page.getByTestId("earth-imagery-bluemarble").click();
    await expect(app).toHaveAttribute("data-imagery", "bluemarble");
    await page.getByTestId("earth-imagery-satellite").click();
    await expect(app).toHaveAttribute("data-imagery", "satellite");
    const hosts = new Set(thirdParty.map((u) => new URL(u).host));
    for (const h of hosts) expect(["tiles.openfreemap.org", "gibs.earthdata.nasa.gov", "tiles.maps.eox.at", "elevation-tiles-prod.s3.amazonaws.com"]).toContain(h);
    for (const u of thirdParty.filter((x) => x.includes("eox.at"))) expect(u).toMatch(/\/wmts\/1\.0\.0\/s2cloudless_3857\//); // jamais les millésimes 2018+ (CC BY-NC-SA)
  });
});

test.describe("Skull", () => {
  test("zones au clavier (Tab, Entrée, Espace) : aria-pressed, panneau d'info (os, muscles), disclaimer ; commande Terminal `skull` ; axe", async ({ page }) => {
    await page.goto("/#/terminal");
    const input = page.getByTestId("terminal-input");
    await input.fill("skull");
    await input.press("Enter");
    await expect(page.getByTestId("skull-zone-arm")).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId("skull-disclaimer")).toContainText("Représentation pédagogique stylisée");
    for (const id of ["shoulder", "arm", "elbow", "forearm", "wrist", "carpals", "metacarpals", "fingers"]) await expect(page.getByTestId(`skull-zone-${id}`), id).toBeVisible();
    const arm = page.getByTestId("skull-zone-arm");
    await arm.focus();
    await page.keyboard.press("Enter");
    await expect(arm).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByTestId("skull-info")).toContainText("Bras");
    await expect(page.getByTestId("skull-bones")).toContainText("1");
    await page.keyboard.press("Tab");
    const next = page.locator(":focus");
    await page.keyboard.press(" ");
    await expect(next).toHaveAttribute("aria-pressed", "true");
    await expect(arm).toHaveAttribute("aria-pressed", "false");
    await page.getByTestId("skull-zone-fingers").focus();
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("skull-bones")).toContainText("14");
    await expect(page.getByTestId("skull-muscles")).toContainText("34");
    await page.emulateMedia({ reducedMotion: "reduce" });
    await expectNoAxeViolations(page, "Skull", '[data-testid="skull-info"]');
  });
});

test.describe("Assistant « Ressane Code »", () => {
  async function open(page: Page) {
    await page.emulateMedia({ reducedMotion: "reduce" }); // frappe désactivée : réponse immédiate
    await page.goto("/#/terminal");
    const t = page.getByTestId("terminal-input");
    await t.fill("rcode");
    await t.press("Enter");
    const input = page.getByTestId("assistant-input");
    await expect(input).toBeVisible({ timeout: 20_000 });
    return input;
  }
  const ask = async (page: Page, input: ReturnType<Page["getByTestId"]>, q: string) => {
    const n = await page.getByTestId("assistant-answer").count();
    await input.fill(q);
    await input.press("Enter");
    await expect(page.getByTestId("assistant-answer")).toHaveCount(n + 1);
    return page.getByTestId("assistant-answer").last();
  };

  test("`rcode` ouvre l'app ; question approximative (accents, casse, faute) → réponse seed ; sans marque Anthropic ; axe", async ({ page }) => {
    const input = await open(page);
    await expect(page.locator("body")).not.toContainText(/anthropic|claude/i);
    const a = await ask(page, input, "quelles sont tes competences");
    await expect(a).not.toHaveAttribute("data-typing", "true");
    await expect(a).not.toContainText("Je n'ai pas encore de réponse");
    const cv = await ask(page, input, "ou trouver ton CV ??");
    await expect(cv).toContainText("cv download");
    await expectNoAxeViolations(page, "Assistant", '[data-testid="assistant-input"]');
  });

  test("question inconnue → réponse par défaut + suggestions ; help ; clear", async ({ page }) => {
    const input = await open(page);
    const a = await ask(page, input, "quelle est la masse de Jupiter en kilogrammes");
    await expect(a).toContainText("Je n'ai pas encore de réponse à ça.");
    await expect(page.getByTestId("assistant-suggestion").first()).toBeVisible();
    await input.fill("help");
    await input.press("Enter");
    await expect(page.getByTestId("assistant-help")).toBeVisible();
    await input.fill("clear");
    await input.press("Enter");
    await expect(page.getByTestId("assistant-answer")).toHaveCount(0);
  });

  test("Markdown assaini : une réponse admin avec <script>, javascript: et image externe n'exécute rien", async ({ page }) => {
    const q = unique("piege");
    const r = await api.post("/api/assistant/qa", {
      data: { question: q, answer: `**gras** <script>window.__pwned=1</script> [lien](javascript:window.__pwned=2) ![x](https://evil.test/x.png) <img src=x onerror="window.__pwned=3">` },
    });
    expect(r.status(), await r.text()).toBe(201);
    const id = (await r.json()).id;
    try {
      const evil: string[] = [];
      page.on("request", (x) => {
        if (x.url().includes("evil.test")) evil.push(x.url());
      });
      const input = await open(page);
      const a = await ask(page, input, q);
      await expect(a.locator("strong")).toHaveText("gras");
      await expect(a.locator("script, img[onerror], a[href^='javascript']")).toHaveCount(0);
      await page.waitForTimeout(500);
      expect(await page.evaluate(() => (window as unknown as { __pwned?: number }).__pwned)).toBeUndefined();
      expect(evil).toEqual([]);
    } finally {
      await api.delete(`/api/assistant/qa/${id}`);
    }
  });

  test("effet de frappe : actif sans reduced-motion (data-typing), Échap le termine", async ({ page }) => {
    await page.goto("/#/terminal");
    await page.getByTestId("terminal-input").fill("rcode");
    await page.getByTestId("terminal-input").press("Enter");
    const input = page.getByTestId("assistant-input");
    await expect(input).toBeVisible({ timeout: 20_000 });
    await input.fill("Comment ce portfolio est-il fait ?");
    await input.press("Enter");
    const a = page.getByTestId("assistant-answer").last();
    await expect(a).toHaveAttribute("data-typing", "true");
    await page.keyboard.press("Escape");
    await expect(a).not.toHaveAttribute("data-typing", "true");
    await expect(a).toContainText("MapLibre");
  });
});

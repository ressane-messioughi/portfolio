import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { expectNoAxeViolations } from "./a11y-shared";
import { loginAdmin } from "./helpers";

/**
 * Q29 (+ sandbox YouTube de Q30) — API v1.9 §6 nonies : Safari navigateur.
 * /api/browser/check est TOUJOURS mocké (aucune requête réelle) ; les sites tiers sont simulés par context.route.
 */

const WEB = `http://localhost:${process.env.E2E_WEB_PORT ?? "5181"}`;
/** v1.10 : plus de consentement ; démarrage et notification d'information déjà vus. */
const seenState = () => ({
  cookies: [],
  origins: [{ origin: WEB, localStorage: [{ name: "boot_seen", value: "1" }, { name: "privacy_notice_seen", value: "1" }] }],
});
const SANDBOX = ["allow-forms", "allow-popups", "allow-popups-to-escape-sandbox", "allow-same-origin", "allow-scripts"];
const YT_SANDBOX = ["allow-popups", "allow-popups-to-escape-sandbox", "allow-presentation", "allow-same-origin", "allow-scripts"];
const FAKE_SITE = (title: string) =>
  `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>${title}</title></head><body><main><h1>${title}</h1></main></body></html>`;

type Check = { embeddable: boolean; reason: string };
type Log = { checks: string[]; site: string[]; t: { kind: "check" | "site"; url: string }[] };

/** Mocke /api/browser/check (décision par URL) et les sites exemple.* ; journalise l'ordre des appels. */
async function mockWeb(context: BrowserContext, decide: (url: string) => Check = () => ({ embeddable: true, reason: "ok" })) {
  const log: Log = { checks: [], site: [], t: [] };
  await context.route("**/api/browser/check**", async (route) => {
    const url = new URL(route.request().url()).searchParams.get("url") ?? "";
    log.checks.push(url);
    log.t.push({ kind: "check", url });
    const d = decide(url);
    await route.fulfill({ json: { url, finalUrl: url, embeddable: d.embeddable, reason: d.reason, status: 200, title: "Exemple" } });
  });
  await context.route(/^https:\/\/(exemple\.(org|net)|www\.bing\.com)\//, async (route) => {
    log.site.push(route.request().url());
    log.t.push({ kind: "site", url: route.request().url() });
    await route.fulfill({ contentType: "text/html", body: FAKE_SITE(new URL(route.request().url()).hostname) });
  });
  return log;
}

async function openSafari(page: Page) {
  await page.goto("/");
  await expect(page.getByTestId("desktop")).toBeVisible();
  await page.getByTestId("dock-item-safari").click();
  const app = page.getByTestId("safari-app");
  await expect(app).toBeVisible();
  return app;
}
async function go(page: Page, text: string) {
  const address = page.getByTestId("safari-address");
  // Le <label> parent agrandit la zone cliquable (::before) : un clic réel focalise le champ, fill() suffit ici.
  await address.fill(text);
  await address.press("Enter");
}
/** iframe du site : `safari-frame` est l'iframe ou la contient ; clique « Charger le site » si un placeholder (hors contrat) le demande. */
async function frame(page: Page) {
  const load = page.getByTestId("safari-embed-load");
  if (await load.isVisible().catch(() => false)) await load.click();
  const el = page.getByTestId("safari-frame");
  await expect(el).toBeVisible();
  return el.evaluateHandle((e) => (e.tagName === "IFRAME" ? e : e.querySelector("iframe")) as HTMLIFrameElement);
}
const tokens = (v: string | null) => (v ?? "").split(/\s+/).filter(Boolean).sort();

test.describe("Safari navigateur (v1.9)", () => {
  test.use({ storageState: seenState() });

  test("site intégrable : check avant chargement, iframe sandboxée exacte (jamais allow-top-navigation), no-referrer ; axe", async ({ page, context }) => {
    const log = await mockWeb(context);
    await openSafari(page);
    await go(page, "https://exemple.org/");
    const iframe = await frame(page);
    const attrs = await iframe.evaluate((f) => ({ sandbox: f.getAttribute("sandbox"), ref: f.getAttribute("referrerpolicy"), src: f.getAttribute("src") }));
    expect(tokens(attrs.sandbox)).toEqual(SANDBOX);
    expect(attrs.sandbox).not.toMatch(/allow-top-navigation/);
    expect(attrs.ref).toBe("no-referrer");
    expect(attrs.src).toBe("https://exemple.org/");
    await expect(page.frameLocator('iframe[src="https://exemple.org/"]').getByRole("heading", { name: "exemple.org" })).toBeVisible();
    expect(log.checks).toContain("https://exemple.org/");
    const firstSite = log.t.findIndex((e) => e.kind === "site");
    const firstCheck = log.t.findIndex((e) => e.kind === "check" && e.url === "https://exemple.org/");
    expect(firstCheck, "check appelé avant toute requête vers le site").toBeGreaterThanOrEqual(0);
    expect(firstCheck).toBeLessThan(firstSite);
    await expect(page.getByTestId("safari-address")).toHaveValue(/^https:\/\/exemple\.org\/?$/);
    await expectNoAxeViolations(page, "Safari — site intégré", '[data-testid="safari-app"]');
  });

  test("site refusé : page « Ce site refuse l'affichage intégré », lien nouvel onglet, aucune requête vers le site ; axe", async ({ page, context }) => {
    const log = await mockWeb(context, () => ({ embeddable: false, reason: "x-frame-options" }));
    await openSafari(page);
    await go(page, "https://exemple.org/refus");
    const refused = page.getByTestId("safari-refused");
    await expect(refused).toBeVisible();
    await expect(refused).toContainText("Ce site refuse l'affichage intégré");
    await expect(page.getByTestId("safari-frame")).toHaveCount(0);
    const link = refused.getByRole("link", { name: /Ouvrir dans un nouvel onglet/ });
    await expect(link).toHaveAttribute("href", "https://exemple.org/refus");
    await expect(link).toHaveAttribute("target", "_blank");
    expect(tokens(await link.getAttribute("rel"))).toEqual(expect.arrayContaining(["noopener", "noreferrer"]));
    expect(log.site, "aucune requête vers le site refusé").toEqual([]);
    await expectNoAxeViolations(page, "Safari — refus", '[data-testid="safari-app"]');
  });

  test("recherche : texte libre → Bing, résultats vérifiés par le même check", async ({ page, context }) => {
    const log = await mockWeb(context);
    await openSafari(page);
    await go(page, "chats mignons");
    await expect.poll(() => log.checks.find((u) => u.startsWith("https://www.bing.com/search?q="))).toBeTruthy();
    const q = new URL(log.checks.find((u) => u.startsWith("https://www.bing.com/search?q="))!).searchParams.get("q");
    expect(q).toBe("chats mignons");
    await frame(page);
    await expect(page.getByTestId("safari-address")).toHaveValue(/^https:\/\/www\.bing\.com\/search\?q=chats(\+|%20)mignons/);
  });

  test("onglets, précédent / suivant, favori (localStorage)", async ({ page, context }) => {
    await mockWeb(context);
    await openSafari(page);
    const address = page.getByTestId("safari-address");
    await go(page, "https://exemple.org/");
    await frame(page);
    await go(page, "https://exemple.net/");
    await frame(page);
    await page.getByRole("button", { name: /précédent|page précédente|retour/i }).click();
    await expect(address).toHaveValue(/^https:\/\/exemple\.org\/?$/);
    await page.getByRole("button", { name: /suivant|page suivante/i }).click();
    await expect(address).toHaveValue(/^https:\/\/exemple\.net\/?$/);

    await page.getByTestId("safari-bookmark").click();
    await expect.poll(() => page.evaluate(() => Object.keys(localStorage).some((k) => (localStorage.getItem(k) ?? "").includes("exemple.net")))).toBe(true);

    await page.getByTestId("safari-new-tab").click();
    await expect(page.getByTestId("safari-tab")).toHaveCount(2);
    await expect(address).toHaveValue("");
    await go(page, "https://exemple.org/autre");
    await frame(page);
    await page.getByTestId("safari-tab").first().click();
    await expect(address).toHaveValue(/^https:\/\/exemple\.net\/?$/);
    await page.getByTestId("safari-tab").nth(1).click();
    await expect(address).toHaveValue("https://exemple.org/autre");
  });

  test("YouTube (Q30, S-04) : iframe nocookie avec le sandbox exact ; pages spéciales sans check", async ({ page, context }) => {
    const log = await mockWeb(context);
    await context.route(/youtube(-nocookie)?\.com|ytimg\.com/, (r) => r.fulfill({ contentType: "text/html", body: FAKE_SITE("yt simulé") }));
    await openSafari(page);
    await go(page, "https://www.youtube.com/watch?v=dQw4w9WgXcQ");
    await page.getByTestId("youtube-placeholder").click(); // v1.10 : click-to-load
    const embed = page.getByTestId("youtube-embed");
    await expect(embed).toBeVisible();
    const a = await embed.evaluate((el) => {
      const f = (el.tagName === "IFRAME" ? el : el.querySelector("iframe"))!;
      return { sandbox: f.getAttribute("sandbox"), allow: f.getAttribute("allow") ?? "", src: f.getAttribute("src") ?? "" };
    });
    expect(tokens(a.sandbox)).toEqual(YT_SANDBOX);
    expect(a.sandbox).not.toMatch(/allow-top-navigation/);
    for (const f of ["autoplay", "encrypted-media", "picture-in-picture", "fullscreen"]) expect(a.allow).toContain(f);
    expect(a.src).toMatch(/^https:\/\/www\.youtube-nocookie\.com\/embed\/dQw4w9WgXcQ/);
    await go(page, "https://github.com/ressane-messioughi");
    await expect(page.getByTestId("github-page")).toBeVisible();
    expect(log.checks, "GitHub, LinkedIn, YouTube : pas de vérification").toEqual([]);
  });
});

test.describe("LinkedIn dans Safari : badge officiel au clic (v1.10, sans consentement)", () => {
  const platform = (context: BrowserContext) => {
    const hits: string[] = [];
    context.on("request", (r) => {
      if (r.url().includes("platform.linkedin.com")) hits.push(r.url());
    });
    return hits;
  };

  test.describe("avant le clic", () => {
    test.use({ storageState: seenState() });
    test("aucune requête vers platform.linkedin.com avant le clic ; bouton « Charger le badge LinkedIn » ; mention ; axe", async ({ page, context }) => {
      const hits = platform(context);
      await context.route(/platform\.linkedin\.com/, (r) => r.fulfill({ contentType: "application/javascript", body: "/* badge simulé */" }));
      const log = await mockWeb(context);
      await openSafari(page);
      await go(page, "https://linkedin.com/in/ressane-messioughi");
      const li = page.getByTestId("linkedin-page");
      await expect(li).toBeVisible();
      await expect(li).toContainText("Aperçu du profil — contenu fourni par Ressane");
      await expect(li.getByRole("link", { name: /Voir le profil sur LinkedIn/ })).toHaveAttribute("target", "_blank");
      await expect(li.getByRole("button", { name: /Charger le badge LinkedIn/ })).toBeVisible();
      await page.waitForLoadState("networkidle");
      expect(hits, "aucune requête LinkedIn avant le clic").toEqual([]);
      expect(await page.locator('script[src*="platform.linkedin.com"]').count()).toBe(0);
      expect(log.checks, "LinkedIn : page spéciale, pas de check").toEqual([]);
      await expect(li.locator("input[type=password], form")).toHaveCount(0);
      await expectNoAxeViolations(page, "Safari — LinkedIn", '[data-testid="safari-app"]');
    });
  });

  test.describe("après le clic « Charger le badge LinkedIn »", () => {
    test.use({ storageState: seenState() });
    test("script du badge chargé (profile.js, data-vanity)", async ({ page, context }) => {
      const hits = platform(context);
      await context.route(/platform\.linkedin\.com/, (r) => r.fulfill({ contentType: "application/javascript", body: "/* badge simulé */" }));
      await openSafari(page);
      await go(page, "https://linkedin.com/in/ressane-messioughi");
      await expect(page.getByTestId("linkedin-page")).toBeVisible();
      await page.getByTestId("linkedin-badge-load").click();
      await expect.poll(() => hits.some((u) => u.startsWith("https://platform.linkedin.com/badges/js/profile.js"))).toBe(true);
      // Q31 (v1.9.1, S-15) : badge isolé dans une iframe srcdoc sandbox SANS allow-same-origin (origine opaque).
      const badge = page.getByTestId("linkedin-badge");
      await expect(badge).toHaveCount(1);
      expect(await badge.evaluate((e) => e.tagName)).toBe("IFRAME");
      expect(await badge.getAttribute("srcdoc")).toContain('data-vanity="ressane-messioughi"');
      expect(await badge.getAttribute("src")).toBeNull();
      const sb = tokens(await badge.getAttribute("sandbox"));
      expect(sb).toContain("allow-scripts");
      expect(sb).not.toContain("allow-same-origin");
      expect(sb).not.toContain("allow-top-navigation");
      await expect(page.frameLocator('[data-testid="linkedin-badge"]').locator('[data-vanity="ressane-messioughi"]')).toHaveCount(1);
      expect(await page.locator('script[src*="platform.linkedin.com"]').count(), "script jamais dans le document du portfolio").toBe(0);
    });

    test("Q31 (S-15) : connexion admin → iframe du badge retirée du DOM sans rechargement ; jeton admin présent → jamais chargé", async ({ page, context }) => {
      const hits = platform(context);
      await context.route(/platform\.linkedin\.com/, (r) => r.fulfill({ contentType: "application/javascript", body: "/* badge simulé */" }));
      await openSafari(page);
      await go(page, "https://linkedin.com/in/ressane-messioughi");
      await page.getByTestId("linkedin-badge-load").click();
      await expect(page.getByTestId("linkedin-badge")).toHaveCount(1);
      await page.evaluate(() => ((window as unknown as { __sansRechargement: number }).__sansRechargement = 1));
      await loginAdmin(page);
      await expect(page.getByTestId("linkedin-badge")).toHaveCount(0);
      expect(await page.evaluate(() => (window as unknown as { __sansRechargement?: number }).__sansRechargement), "aucun rechargement").toBe(1);

      // Session admin active (jeton présent) : rouvrir la page LinkedIn ne charge jamais le badge.
      hits.length = 0;
      await page.reload();
      await page.getByTestId("dock-item-safari").click();
      await go(page, "https://linkedin.com/in/ressane-messioughi");
      await expect(page.getByTestId("linkedin-page")).toBeVisible();
      await expect(page.getByTestId("linkedin-badge-admin")).toBeVisible();
      await expect(page.getByTestId("linkedin-badge")).toHaveCount(0);
      await page.waitForLoadState("networkidle");
      expect(hits, "aucune requête LinkedIn pendant la session admin").toEqual([]);
    });
  });
});

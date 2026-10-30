import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { expectNoAxeViolations } from "./a11y-shared";

/**
 * v1.7 — Liens GitHub / LinkedIn : un clic simple ouvre le Safari INTERNE (pages construites par le site, aucune
 * iframe tierce, aucune navigation de la page) ; Cmd/Ctrl-clic et le bouton « Ouvrir sur … » ouvrent un vrai onglet
 * sans `window.opener`. GitHub passe par /api/github/profile, mocké ici (page.route) ; sites externes simulés.
 */

const profileSrc = readFileSync(fileURLToPath(new URL("../../client/src/content/profile.ts", import.meta.url)), "utf8");
function socialUrl(id: "github" | "linkedin"): string {
  const m = profileSrc.match(new RegExp(`id:\\s*"${id}"[\\s\\S]*?url:\\s*"([^"]+)"`));
  if (!m) throw new Error(`URL ${id} introuvable dans client/src/content/profile.ts`);
  return m[1];
}
const URLS = { github: socialUrl("github"), linkedin: socialUrl("linkedin") } as const;
const HOSTS = { github: /^https:\/\/(www\.)?github\.com\//, linkedin: /^https:\/\/([a-z]{2,3}\.|www\.)?linkedin\.com\// };
const LOGIN = new URL(URLS.github).pathname.split("/").filter(Boolean)[0];

export const GITHUB_PROFILE = {
  user: {
    login: LOGIN,
    name: "Ressane Messioughi",
    avatarUrl: "/icons/github.svg",
    bio: "Développeur web",
    htmlUrl: `https://github.com/${LOGIN}`,
    blog: "https://ressane.fr",
    location: "Lyon",
    company: null,
    followers: 12,
    following: 3,
    publicRepos: 2,
    createdAt: "2020-01-01T00:00:00Z",
  },
  repos: ["portfolio-e2e", "outil-e2e"].map((name, i) => ({
    name,
    fullName: `${LOGIN}/${name}`,
    description: `Dépôt ${name}`,
    htmlUrl: `https://github.com/${LOGIN}/${name}`,
    homepage: null,
    language: "TypeScript",
    stars: 5 - i,
    forks: 0,
    topics: ["react"],
    fork: false,
    archived: false,
    pushedAt: "2026-10-01T00:00:00Z",
    updatedAt: "2026-10-01T00:00:00Z",
  })),
  fetchedAt: "2026-10-27T10:00:00.000Z",
  stale: false,
};

async function mockGithub(page: Page, status = 200) {
  await page.route("**/api/github/profile", (route) =>
    status === 200
      ? route.fulfill({ status, contentType: "application/json", body: JSON.stringify(GITHUB_PROFILE) })
      : route.fulfill({ status, contentType: "application/json", body: JSON.stringify({ error: { code: "UPSTREAM_UNAVAILABLE", message: "GitHub indisponible." } }) }),
  );
}

async function stubExternalSites(context: BrowserContext) {
  await context.route(/^https:\/\/([a-z0-9-]+\.)*(github\.com|linkedin\.com|google\.com)\//, (route) =>
    route.fulfill({ status: 200, contentType: "text/html", body: "<!doctype html><title>externe</title><p>site externe simulé</p>" }),
  );
}

/** Surveille toute navigation hors du portfolio (le hash interne est autorisé). */
function watchExternalNavigation(page: Page): string[] {
  const nav: string[] = [];
  const origin = new URL(page.url() || "http://localhost").origin;
  page.on("framenavigated", (frame) => {
    if (frame === page.mainFrame() && !frame.url().startsWith(origin) && frame.url() !== "about:blank") nav.push(frame.url());
  });
  return nav;
}

/** L'action ouvre Safari interne sur `id` : aucune popup, aucune navigation externe, page construite. */
async function expectOpensInSafari(page: Page, context: BrowserContext, id: "github" | "linkedin", action: () => Promise<void>) {
  const nav = watchExternalNavigation(page);
  const popups: string[] = [];
  context.on("page", (p) => popups.push(p.url()));
  await action();
  const safari = page.getByTestId("safari-app");
  await expect(safari).toBeVisible();
  await expect(safari).toHaveAttribute("data-site", id);
  await expect(page.getByTestId("safari-address")).toHaveValue(id === "github" ? `https://github.com/${LOGIN}` : URLS.linkedin);
  await expect(page.getByTestId(`${id}-page`)).toBeVisible();
  expect(new URL(page.url()).hash).toMatch(/^#\/safari\//);
  expect(page.locator('[data-testid="safari-app"] iframe'), "aucune iframe tierce dans Safari").toHaveCount(0);
  expect(popups, "aucun nouvel onglet sur clic simple").toEqual([]);
  expect(nav, "la page du portfolio a quitté le site").toEqual([]);
}

/** Déclenche `action`, attend le nouvel onglet : URL attendue, pas d'opener. */
async function expectOpensInNewTab(page: Page, context: BrowserContext, url: string, action: () => Promise<void>) {
  const before = page.url();
  const [popup] = await Promise.all([context.waitForEvent("page"), action()]);
  await popup.waitForLoadState("domcontentloaded");
  expect(popup.url()).toBe(url);
  expect(await popup.evaluate(() => window.opener)).toBeNull();
  await popup.close();
  expect(page.url()).toBe(before);
}

test.describe("Liens GitHub / LinkedIn → Safari interne (v1.7, desktop)", () => {
  test.beforeEach(async ({ page, context }) => {
    await mockGithub(page);
    await stubExternalSites(context);
  });

  test("URLs du profil : https, domaines officiels", () => {
    expect(URLS.github).toMatch(HOSTS.github);
    expect(URLS.linkedin).toMatch(HOSTS.linkedin);
  });

  for (const id of ["github", "linkedin"] as const) {
    test(`Dock : ${id} ouvre Safari (nom accessible « s'ouvre dans Safari »)`, async ({ page, context }) => {
      await page.goto("/");
      const item = page.getByTestId(`dock-link-${id}`);
      await expect(item).toBeVisible();
      await expect(item).toHaveAccessibleName(/s'ouvre dans Safari$/);
      await expectOpensInSafari(page, context, id, () => item.click());
    });

    test(`icône du bureau : ${id} (double-clic, puis Entrée)`, async ({ page, context }) => {
      await page.goto("/");
      const icon = page.getByTestId(`desktop-icon-${id}`);
      await expect(icon).toBeVisible();
      await expectOpensInSafari(page, context, id, () => icon.dblclick());
      await page.goto("/");
      await expectOpensInSafari(page, context, id, async () => {
        await page.getByTestId(`desktop-icon-${id}`).focus();
        await page.keyboard.press("Enter");
      });
    });

    test(`menu Aller et Spotlight : ${id}`, async ({ page, context }) => {
      await page.goto("/");
      await page.getByTestId("menubar-menu-go").click();
      await expectOpensInSafari(page, context, id, () => page.getByTestId(`menu-item-go-${id}`).click());
      await page.goto("/");
      await page.getByTestId("menubar-search").click();
      await page.getByTestId("spotlight-input").fill(id);
      const result = page.getByTestId(`spotlight-result-link-${id}`);
      await expect(result).toBeVisible();
      await expectOpensInSafari(page, context, id, () => result.click());
    });

    test(`Safari ${id} : « Ouvrir sur … » = vrai onglet sans opener`, async ({ page, context }) => {
      await page.goto("/");
      await expectOpensInSafari(page, context, id, () => page.getByTestId(`dock-link-${id}`).click());
      const ext = page.getByTestId("safari-open-external");
      await expect(ext).toHaveAttribute("target", "_blank");
      expect(((await ext.getAttribute("rel")) ?? "").split(/\s+/)).toEqual(expect.arrayContaining(["noopener", "noreferrer"]));
      await expect(ext).toHaveAccessibleName(/s'ouvre dans un nouvel onglet$/);
      const href = (await ext.getAttribute("href"))!;
      expect(href).toMatch(HOSTS[id]);
      await expectOpensInNewTab(page, context, href, () => ext.click());
    });
  }

  for (const app of [
    { id: "about", hash: "a-propos" },
    { id: "contact", hash: "contact" },
    { id: "cv", hash: "cv/texte" }, // LinkedIn depuis le CV (Q19)
  ] as const) {
    test(`liens sociaux de l'app ${app.id} : href réel, clic → Safari, Ctrl/Cmd-clic → vrai onglet`, async ({ page, context }) => {
      for (const id of ["github", "linkedin"] as const) {
        await page.goto("about:blank"); // rechargement complet : la fenêtre Safari précédente ne recouvre pas le lien
        await page.goto(`/#/${app.hash}`);
        const win = page.getByTestId(`window-${app.id}`);
        await expect(win).toBeVisible();
        const link = win.getByTestId(`social-${id}`).first();
        await expect(link, `social-${id} absent de ${app.id}`).toBeVisible();
        await expect(link).toHaveAttribute("href", URLS[id]);
        await expect(link).toHaveAttribute("target", "_blank");
        expect(((await link.getAttribute("rel")) ?? "").split(/\s+/)).toEqual(expect.arrayContaining(["noopener", "noreferrer"]));
        await expect(link).toHaveAccessibleName(/s'ouvre dans Safari$/);
        // Cmd/Ctrl-clic : le portfolio NE doit PAS intercepter le clic (comportement natif « nouvel onglet ») ni ouvrir Safari.
        await page.evaluate(() => {
          (window as unknown as { __prevented?: boolean[] }).__prevented = [];
          document.addEventListener("click", (e) => (window as unknown as { __prevented: boolean[] }).__prevented.push(e.defaultPrevented), { once: true });
        });
        await link.click({ modifiers: ["ControlOrMeta"] });
        expect(await page.evaluate(() => (window as unknown as { __prevented: boolean[] }).__prevented)).toEqual([false]);
        await expect(page.getByTestId("safari-app")).toHaveCount(0);
        for (const extra of context.pages().slice(1)) await extra.close();
        await expectOpensInSafari(page, context, id, () => link.click());
      }
    });
  }

  test("GitHub : dépôts de l'API affichés (data-state ready) ; 502 → état d'erreur, pas de plantage", async ({ page }) => {
    await page.goto("/");
    await page.getByTestId("dock-link-github").click();
    const gh = page.getByTestId("github-page");
    await expect(gh).toHaveAttribute("data-state", "ready");
    await expect(gh.getByTestId("github-repo")).toHaveCount(2);
    await expect(gh.getByTestId("github-repo").first()).toHaveAttribute("data-repo", "portfolio-e2e");
    await expect(gh).toContainText("Ressane Messioughi");

    await page.unroute("**/api/github/profile");
    await mockGithub(page, 502);
    await page.goto("/");
    await page.getByTestId("dock-link-github").click();
    await expect(page.getByTestId("github-page")).toHaveAttribute("data-state", "error");
    await expect(page.getByTestId("safari-open-external")).toBeVisible();
  });

  test("hash direct #/safari/<url> d'un site tiers (v1.9) → check, refus → page dédiée + vrai onglet, aucune iframe", async ({ page, context }) => {
    const url = "https://www.google.com/search?q=chats";
    await context.route("**/api/browser/check**", (r) => { const u = new URL(r.request().url()).searchParams.get("url") ?? ""; return r.fulfill({ json: { url: u, finalUrl: u, embeddable: false, reason: "x-frame-options", status: 200, title: null } }); });
    await page.goto(`/#/safari/${encodeURIComponent(url)}`);
    const box = page.getByTestId("safari-refused");
    await expect(box).toContainText("Ce site refuse l'affichage intégré");
    await expect(page.locator('[data-testid="safari-app"] iframe')).toHaveCount(0);
    const open = box.getByRole("link", { name: /Ouvrir dans un nouvel onglet/ });
    await expectOpensInNewTab(page, context, url, () => open.click());
  });

  test("axe : Safari (GitHub, LinkedIn)", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    for (const id of ["github", "linkedin"] as const) {
      await page.goto("/");
      await page.getByTestId(`dock-link-${id}`).click();
      await expect(page.getByTestId(`${id}-page`)).toBeVisible();
      if (id === "github") await expect(page.getByTestId("github-page")).toHaveAttribute("data-state", "ready");
      await expectNoAxeViolations(page, `Safari ${id}`, '[data-testid="window-safari"]');
    }
  });

  test("aucun lien externe sans target=_blank + rel noopener noreferrer", async ({ page }) => {
    for (const hash of ["a-propos", "contact", "cv/texte", "projets", "blog"]) {
      await page.goto(`/#/${hash}`);
      await page.waitForLoadState("networkidle");
    }
    const bad = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLAnchorElement>('a[href^="http"]')]
        .filter((a) => new URL(a.href).origin !== location.origin)
        .filter((a) => {
          const rel = (a.getAttribute("rel") ?? "").split(/\s+/);
          return a.target !== "_blank" || !rel.includes("noopener") || !rel.includes("noreferrer");
        })
        .map((a) => `${a.closest("[data-testid]")?.getAttribute("data-testid") ?? "?"} → ${a.href}`),
    );
    expect(bad).toEqual([]);
  });
});

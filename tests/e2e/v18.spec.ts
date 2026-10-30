import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { expectNoAxeViolations } from "./a11y-shared";
import { API_URL, EMPTY_STATE, adminApi, audioState, loginAdmin, trackAudioElements } from "./helpers";

/**
 * Q23 / Q25 — v1.8 : démarrage MS-DOS (1re visite) + ouverture scindée ; consentement cookies (historique Terminal,
 * YouTube nocookie) ; bascule de fond du Centre de contrôle ; « play <titre> » ; Admin > Démarrage / Historique ; axe ;
 * aucune requête Google Fonts.
 */
const fixture = (name: string) => readFileSync(fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url)));
const VIDEO_URL = "https://youtu.be/dQw4w9WgXcQ";
const VIDEO_ID = "dQw4w9WgXcQ";
const E2E = "E2E v18";
/** src de l'iframe YouTube : youtube-embed est l'iframe elle-même ou la contient. */
const embedSrc = (page: Page) =>
  page.getByTestId("youtube-embed").evaluate((el) => (el.tagName === "IFRAME" ? el : el.querySelector("iframe"))?.getAttribute("src") ?? null);

let originalBoot: Record<string, unknown> | undefined;
async function withApi<T>(fn: (api: APIRequestContext) => Promise<T>) {
  const api = await adminApi();
  try {
    return await fn(api);
  } finally {
    await api.dispose();
  }
}
/** Démarrage court et rapide pour les tests (restauré en fin de fichier). */
async function shortBoot(extra: Record<string, unknown> = {}) {
  await withApi(async (api) => {
    if (!originalBoot) originalBoot = ((await (await api.get("/api/settings")).json()) as { boot: Record<string, unknown> }).boot;
    const lines = [
      { text: "RM-BIOS e2e", color: "white", delayMs: 0 },
      { text: "640K OK", color: "green", delayMs: 50 },
      { text: "Prêt.", color: "green", delayMs: 50 },
    ];
    const res = await api.patch("/api/settings", { data: { boot: { enabled: true, speed: 4, lines, ...extra } } });
    expect(res.status(), await res.text()).toBe(200);
  });
}
test.afterAll(async () => {
  if (originalBoot) await withApi((api) => api.patch("/api/settings", { data: { boot: originalBoot } }));
});

async function toSession(page: Page) {
  const screen = page.getByTestId("boot-screen");
  await expect(screen).toBeVisible();
  await expect(screen).toHaveAttribute("data-phase", "session", { timeout: 15_000 });
  await expect(page.getByTestId("boot-welcome")).toBeVisible();
  return screen;
}
const desktopReady = async (page: Page) => {
  await expect(page.getByTestId("boot-screen")).toHaveCount(0);
  await expect(page.getByTestId("desktop")).toBeVisible();
};

test.describe("Démarrage MS-DOS (1re visite)", () => {
  test.use({ storageState: EMPTY_STATE });
  test.beforeEach(() => shortBoot());

  test("lignes puis « Passer » focalisé ; Échap → bureau ; boot_seen ; 2e visite : rien", async ({ page }) => {
    await page.goto("/");
    const screen = page.getByTestId("boot-screen");
    await expect(screen).toBeVisible();
    await expect(page.getByTestId("boot-skip")).toBeFocused();
    await expect(page.getByTestId("privacy-notice"), "notification masquée pendant le démarrage").toHaveCount(0);
    await page.keyboard.press("Escape");
    await desktopReady(page);
    expect(await page.evaluate(() => localStorage.getItem("boot_seen"))).toBe("1");
    await page.reload();
    await expect(page.getByTestId("desktop")).toBeVisible();
    await page.waitForTimeout(500);
    await expect(page.getByTestId("boot-screen")).toHaveCount(0);
  });

  test("« Passer » (clic) → bureau", async ({ page }) => {
    await page.goto("/");
    await page.getByTestId("boot-skip").click();
    await desktopReady(page);
  });

  test("session « Bienvenue » : un petit scroll se referme ; la molette au-delà du seuil ouvre (écran scindé)", async ({ page }) => {
    await page.goto("/");
    const screen = await toSession(page);
    await expect(page.getByTestId("boot-split-top")).toBeVisible();
    await expect(page.getByTestId("boot-split-bottom")).toBeVisible();
    await expect(page.getByTestId("boot-scroll-hint")).toBeVisible();
    await page.mouse.move(700, 450);
    const top0 = (await page.getByTestId("boot-split-top").boundingBox())!.y;
    await page.mouse.wheel(0, 60);
    await page.waitForTimeout(900);
    await expect(screen, "petit scroll : l'écran doit rester (se refermer)").toBeVisible();
    expect(Math.abs((await page.getByTestId("boot-split-top").boundingBox())!.y - top0), "le volet doit revenir en place (±2 px, arrondi sous-pixel)").toBeLessThanOrEqual(2);
    for (let i = 0; i < 8; i++) await page.mouse.wheel(0, 250);
    await desktopReady(page);
  });

  for (const key of ["Enter", "ArrowDown", " "] as const) {
    test(`session : la touche « ${key === " " ? "Espace" : key} » ouvre la session`, async ({ page }) => {
      await page.goto("/");
      await toSession(page);
      await page.keyboard.press(key);
      await desktopReady(page);
    });
  }

  test("bouton « Ouvrir la session » ; axe sur l'écran de démarrage et la session", async ({ page }) => {
    await page.goto("/");
    await expectNoAxeViolations(page, "démarrage (lignes)");
    await toSession(page);
    await expectNoAxeViolations(page, "démarrage (session)");
    await page.getByTestId("boot-open").click();
    await desktopReady(page);
  });

  test("reduced-motion : data-reduced, fondu ≤ 1 s après l'ouverture", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    const screen = await toSession(page);
    await expect(screen).toHaveAttribute("data-reduced", "true");
    const t0 = Date.now();
    await page.keyboard.press("Enter");
    await expect(screen).toHaveCount(0, { timeout: 1_500 });
    expect(Date.now() - t0).toBeLessThan(1_500);
  });

  test("boot.enabled = false : aucun écran de démarrage même à la 1re visite", async ({ page }) => {
    await shortBoot({ enabled: false });
    await page.goto("/");
    await expect(page.getByTestId("desktop")).toBeVisible();
    await page.waitForTimeout(500);
    await expect(page.getByTestId("boot-screen")).toHaveCount(0);
  });
});

test.describe("v1.10 : plus de consentement (Q25 obsolète) — historique relié à la visite, YouTube au clic", () => {
  async function terminal(page: Page, cmd: string) {
    await page.goto("/#/terminal");
    const input = page.getByTestId("terminal-input");
    await expect(input).toBeVisible();
    await input.fill(cmd);
    await input.press("Enter");
  }
  const asHuman = (page: Page) =>
    page.context().addInitScript(() => Object.defineProperty(Navigator.prototype, "webdriver", { get: () => false, configurable: true }));

  test("aucune bannière Oui/Non ; clé `consent` v1.8 supprimée au chargement", async ({ page, context }) => {
    await context.addInitScript(() => {
      if (!sessionStorage.getItem("__seeded")) {
        localStorage.setItem("consent", "granted");
        sessionStorage.setItem("__seeded", "1");
      }
    });
    await page.goto("/");
    await expect(page.getByTestId("desktop")).toBeVisible();
    for (const id of ["consent-banner", "consent-yes", "consent-no", "cc-cookies"]) await expect(page.getByTestId(id)).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => localStorage.getItem("consent"))).toBeNull();
  });

  test("historique Terminal : POST avec sessionId = visitId de la visite en cours ; aucun envoi sans visite (webdriver)", async ({ page }) => {
    const posts: Array<{ sessionId: string }> = [];
    page.on("request", (r) => {
      if (r.url().endsWith("/api/terminal/history") && r.method() === "POST") posts.push(r.postDataJSON());
    });
    await terminal(page, "whoami");
    await page.waitForTimeout(800);
    expect(posts, "navigator.webdriver : pas de visite, donc pas d'historique").toEqual([]);

    await asHuman(page);
    const visit = page.waitForResponse((r) => r.url().endsWith("/api/visits") && r.request().method() === "POST", { timeout: 15_000 });
    await page.goto("/");
    const visitId = ((await (await visit).json()) as { visitId: string }).visitId;
    const input = page.getByTestId("terminal-input");
    await page.goto("/#/terminal");
    const post = page.waitForResponse((r) => r.url().endsWith("/api/terminal/history") && r.request().method() === "POST");
    await input.fill("whoami");
    await input.press("Enter");
    const res = await post;
    expect(res.status()).toBe(204);
    const body = res.request().postDataJSON() as { input: string; resolved: string | null; sessionId: string };
    expect(body).toMatchObject({ input: "whoami", resolved: "whoami" });
    expect(body.sessionId).toBe(visitId);
    expect(await page.evaluate(() => sessionStorage.getItem("terminal_session")), "plus de sessionStorage").toBeNull();
  });

  test("YouTube : vignette sans aucune requête jusqu'au clic, puis iframe nocookie", async ({ page, context }) => {
    const youtube: string[] = [];
    page.on("request", (r) => {
      if (/youtube(-nocookie)?\.com|ytimg\.com|googlevideo/.test(r.url())) youtube.push(r.url());
    });
    await context.route(/youtube(-nocookie)?\.com|ytimg\.com/, (r) => r.fulfill({ status: 200, contentType: "text/html", body: "<p>yt simulé</p>" }));
    await terminal(page, `youtube ${VIDEO_URL}`);
    await expect(page.getByTestId("safari-app")).toHaveAttribute("data-site", "youtube");
    const ph = page.getByTestId("youtube-placeholder");
    await expect(ph).toHaveAttribute("data-video-id", VIDEO_ID);
    await expect(page.getByTestId("youtube-embed")).toHaveCount(0);
    await page.waitForTimeout(800);
    expect(youtube, "aucune requête YouTube avant le clic").toEqual([]);
    await ph.click();
    await expect(page.getByTestId("youtube-embed")).toHaveAttribute("data-video-id", VIDEO_ID);
    expect(await embedSrc(page)).toMatch(new RegExp(`^https://www\\.youtube-nocookie\\.com/embed/${VIDEO_ID}`));

    // Autre page YouTube (recherche) : passe par le check v1.9 ; youtube.com refuse l'intégration → page dédiée.
    await context.route("**/api/browser/check**", (r) => { const u = new URL(r.request().url()).searchParams.get("url") ?? ""; return r.fulfill({ json: { url: u, finalUrl: u, embeddable: false, reason: "x-frame-options", status: 200, title: null } }); });
    await terminal(page, "youtube chats mignons");
    await expect(page.getByTestId("safari-refused")).toBeVisible();
  });
});

test.describe("Fond : bascule image / vidéo (Centre de contrôle)", () => {
  test.afterAll(() =>
    withApi((api) => api.patch("/api/settings", { data: { wallpaperMode: "scene", wallpaperImageUrl: null, wallpaperVideoUrl: null, wallpaperVideoPosterUrl: null } })),
  );

  test("cc-wallpaper-toggle présent seulement si image ET vidéo ; bascule locale mémorisée, aucun appel API", async ({ page }) => {
    await withApi((api) => api.patch("/api/settings", { data: { wallpaperMode: "scene", wallpaperImageUrl: null, wallpaperVideoUrl: null } }));
    await page.goto("/");
    await page.getByTestId("menubar-control-center").click();
    await expect(page.getByTestId("control-center")).toBeVisible();
    await expect(page.getByTestId("cc-wallpaper-toggle")).toHaveCount(0);

    await withApi(async (api) => {
      const up = async (name: string, mimeType: string) =>
        ((await (await api.post("/api/uploads", { multipart: { file: { name, mimeType, buffer: fixture(name) } } })).json()) as { url: string }).url;
      const img = await up("poster.png", "image/png");
      const vid = await up("fond.webm", "video/webm");
      const r = await api.patch("/api/settings", { data: { wallpaperMode: "video", wallpaperVideoUrl: vid, wallpaperImageUrl: img } });
      expect(r.status(), await r.text()).toBe(200);
    });
    const writes: string[] = [];
    page.on("request", (r) => r.url().includes("/api/settings") && r.method() !== "GET" && writes.push(r.method()));
    await page.reload();
    await expect(page.getByTestId("wallpaper")).toHaveAttribute("data-mode", "video");
    await page.getByTestId("menubar-control-center").click();
    const toggle = page.getByTestId("cc-wallpaper-toggle");
    await expect(toggle).toBeVisible();
    await toggle.click();
    await expect(page.getByTestId("wallpaper")).toHaveAttribute("data-mode", "image");
    expect(await page.evaluate(() => localStorage.getItem("wallpaper_pref"))).toBe("image");
    await page.reload();
    await expect(page.getByTestId("wallpaper")).toHaveAttribute("data-mode", "image");
    expect(writes).toEqual([]);
  });
});

test.describe("Terminal : play <titre> (v1.8)", () => {
  test.afterAll(() =>
    withApi(async (api) => {
      const items = ((await (await api.get("/api/tracks?status=all")).json()) as { items: Array<{ id: number; title: string }> }).items;
      for (const t of items.filter((x) => x.title.startsWith(E2E))) await api.delete(`/api/tracks/${t.id}`);
    }),
  );

  test("« play <titre> » lance la piste sans ouvrir Musique + notification ; titre inconnu → « Aucun morceau trouvé »", async ({ page }) => {
    await withApi(async (api) => {
      const up = await api.post("/api/uploads", { multipart: { file: { name: "piste.wav", mimeType: "audio/wav", buffer: fixture("piste.wav") } } });
      const url = ((await up.json()) as { url: string }).url;
      expect((await api.post("/api/tracks", { data: { title: `${E2E} Écho`, artist: "Ressane", url } })).status()).toBe(201);
    });
    await page.addInitScript(trackAudioElements);
    await page.goto("/#/terminal");
    const input = page.getByTestId("terminal-input");
    await input.fill("play e2e v18 echo"); // casse et accents ignorés
    await input.press("Enter");
    await expect(page.getByTestId("toast-info")).toContainText(`♪ ${E2E} Écho — Ressane`);
    await expect(page.getByTestId("window-music")).toHaveCount(0);
    await expect
      .poll(async () => (await page.evaluate(audioState)).some((a) => !a.paused && a.t > 0), { message: "aucun audio en lecture" })
      .toBe(true);
    await input.fill("pause");
    await input.press("Enter");
    await expect.poll(async () => (await page.evaluate(audioState)).every((a) => a.paused)).toBe(true);
    await input.fill("play morceau-introuvable-xyz");
    await input.press("Enter");
    await expect(page.getByTestId("terminal-output")).toContainText("Aucun morceau trouvé : morceau-introuvable-xyz");
  });
});

test.describe("Admin v1.8 : Démarrage et Historique", () => {
  test("Admin > Démarrage : modifier le texte d'accueil, enregistrer, aperçu sans toucher boot_seen ; axe", async ({ page }) => {
    const admin = await loginAdmin(page);
    await admin.getByTestId("admin-nav-demarrage").click();
    const section = admin.getByTestId("admin-section-demarrage");
    await expect(section).toBeVisible();
    await expect(section.getByTestId("boot-line").first()).toBeVisible();
    await section.getByTestId("boot-welcome-text").fill("Bienvenue E2E");
    const save = page.waitForResponse((r) => r.url().endsWith("/api/settings") && r.request().method() === "PATCH");
    await section.getByTestId("boot-save").click();
    const res = await save;
    expect(res.status()).toBe(200);
    expect(((await res.json()) as { boot: { welcomeText: string } }).boot.welcomeText).toBe("Bienvenue E2E");
    await page.emulateMedia({ reducedMotion: "reduce" });
    await expectNoAxeViolations(page, "Admin > Démarrage", '[data-testid="window-admin"]');
    await section.getByTestId("boot-preview").click();
    await expect(page.getByTestId("boot-screen")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("boot-screen")).toHaveCount(0);
    expect(await page.evaluate(() => localStorage.getItem("boot_seen"))).toBe("1");
    await withApi((api) => api.patch("/api/settings", { data: { boot: { welcomeText: "Bienvenue" } } }));
  });

  test("Admin > Historique : lignes, filtre « inconnues », export CSV ; axe", async ({ page }) => {
    await withApi(async () => {
      const sid = "6f1c1d2e-3a4b-4c5d-8e9f-0a1b2c3d4e5f";
      for (const [input, resolved] of [["e2e-hist projets", "projets"], ["e2e-hist inconnue", null]] as const) {
        const r = await page.request.post(`${API_URL}/api/terminal/history`, { data: { input, resolved, sessionId: sid } });
        expect(r.status()).toBe(204);
      }
    });
    const admin = await loginAdmin(page);
    await admin.getByTestId("admin-nav-historique").click();
    const section = admin.getByTestId("admin-section-historique");
    await expect(section.getByTestId("history-table")).toBeVisible();
    await section.getByTestId("history-q").fill("e2e-hist");
    await expect(section.getByTestId("history-row")).toHaveCount(2);
    await section.getByTestId("history-unknown").check();
    await expect(section.getByTestId("history-row")).toHaveCount(1);
    await expect(section.getByTestId("history-row")).toContainText("e2e-hist inconnue");
    const [download] = await Promise.all([page.waitForEvent("download"), section.getByTestId("history-export").click()]);
    expect(download.suggestedFilename()).toBe("terminal-history.csv");
    await page.emulateMedia({ reducedMotion: "reduce" });
    await expectNoAxeViolations(page, "Admin > Historique", '[data-testid="window-admin"]');
  });
});

test("aucune requête vers Google Fonts (polices auto-hébergées)", async ({ page }) => {
  const google: string[] = [];
  page.on("request", (r) => /fonts\.(googleapis|gstatic)\.com/.test(r.url()) && google.push(r.url()));
  for (const hash of ["", "#/a-propos", "#/terminal", "#/projets", "#/musique"]) {
    await page.goto(`/${hash}`);
    await page.waitForLoadState("networkidle");
  }
  expect(google).toEqual([]);
});

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, test, type APIRequestContext, type Locator, type Page } from "@playwright/test";
import { expectNoAxeViolations } from "./a11y-shared";
import { SEEN_STATE, adminApi, audioState, loginAdmin, trackAudioElements, unique } from "./helpers";

/**
 * Q19 / Q21 — v1.7 : Admin > Bureau persistant ; déplacement visiteur NON persistant ; QuickTime ; Musique ;
 * pastilles de nouvelles publications ; axe sur les nouvelles apps.
 */
const fixture = (name: string) => readFileSync(fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url)));
const E2E = "E2E v17";

type Item = { id: string };
async function resetDesktop(api: APIRequestContext) {
  const s = (await (await api.get("/api/settings")).json()) as { desktop: { items: Item[] } };
  const reset = s.desktop.items.map((i) => ({ id: i.id, reset: true }));
  const res = await api.patch("/api/settings", { data: { desktop: { ...(reset.length ? { items: reset } : {}), shortcuts: [] } } });
  expect(res.status(), await res.text()).toBe(200);
}

async function cleanupMedia(api: APIRequestContext) {
  for (const kind of ["videos", "tracks"] as const) {
    const items = ((await (await api.get(`/api/${kind}?status=all`)).json()) as { items: Array<{ id: number; title: string }> }).items;
    for (const v of items.filter((x) => x.title.startsWith(E2E))) await api.delete(`/api/${kind}/${v.id}`);
  }
}

async function upload(api: APIRequestContext, name: string, mimeType: string) {
  const res = await api.post("/api/uploads", { multipart: { file: { name, mimeType, buffer: fixture(name) } } });
  expect(res.status(), await res.text()).toBe(201);
  return ((await res.json()) as { url: string }).url;
}

const box = async (l: Locator) => {
  const b = await l.boundingBox();
  expect(b, "élément sans boîte").not.toBeNull();
  return { x: Math.round(b!.x), y: Math.round(b!.y) };
};

test.describe("Bureau : admin persistant, visiteur éphémère (v1.7)", () => {
  test.beforeEach(async () => {
    const api = await adminApi();
    await resetDesktop(api);
    await api.dispose();
  });
  test.afterAll(async () => {
    const api = await adminApi();
    await resetDesktop(api);
    await api.dispose();
  });

  test("visiteur : M + flèches + Entrée déplace l'icône ; aucun PATCH ; au rechargement l'icône revient à sa place", async ({ page }) => {
    const patches: string[] = [];
    page.on("request", (r) => {
      if (r.url().includes("/api/settings") && r.method() !== "GET") patches.push(`${r.method()} ${r.url()}`);
    });
    await page.goto("/");
    const item = page.getByTestId("desktop-item-app:projects");
    await expect(item).toBeVisible();
    const origin = await box(item);

    await page.getByTestId("desktop-icon-projects").focus();
    await page.keyboard.press("m");
    await expect(item).toHaveAttribute("data-moving", "true");
    await expect(page.getByTestId("desktop-move-announcer")).not.toBeEmpty();
    // Les icônes sont alignées à droite : on déplace vers la gauche (vers la droite, la position est bornée au bord).
    for (let i = 0; i < 30; i++) await page.keyboard.press("ArrowLeft");
    for (let i = 0; i < 20; i++) await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    await expect(item).not.toHaveAttribute("data-moving", "true");
    await expect(item).toHaveAttribute("data-moved", "true");
    const moved = await box(item);
    expect(origin.x - moved.x, "déplacement horizontal visible").toBeGreaterThan(10);
    expect(moved.y - origin.y, "déplacement vertical visible").toBeGreaterThan(5);

    await page.reload();
    await expect(item).toBeVisible();
    await expect(item).not.toHaveAttribute("data-moved", "true");
    expect(await box(item), "la position du visiteur ne doit pas survivre au rechargement").toEqual(origin);
    expect(patches, "le déplacement visiteur ne doit jamais appeler l'API").toEqual([]);
  });

  test("visiteur : Échap annule le déplacement en cours", async ({ page }) => {
    await page.goto("/");
    const item = page.getByTestId("desktop-item-app:cv");
    const origin = await box(item);
    await page.getByTestId("desktop-icon-cv").focus();
    await page.keyboard.press("m");
    for (let i = 0; i < 20; i++) await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("Escape");
    await expect(item).not.toHaveAttribute("data-moving", "true");
    expect(await box(item)).toEqual(origin);
  });

  test("Admin > Bureau : déplacer (Maj+flèches), renommer, masquer → enregistré, conservé au rechargement (visiteur compris)", async ({ page, browser }) => {
    const admin = await loginAdmin(page);
    await admin.getByTestId("admin-nav-bureau").click();
    await expect(admin.getByTestId("admin-section-bureau")).toBeVisible();

    const prev = admin.getByTestId("admin-desktop-preview-app:projects");
    await prev.focus();
    for (let i = 0; i < 3; i++) await page.keyboard.press("Shift+ArrowRight");
    for (let i = 0; i < 2; i++) await page.keyboard.press("Shift+ArrowDown");
    await expect(prev).toHaveAttribute("data-custom", "true");
    await admin.getByTestId("admin-desktop-label-app:cv").fill("Mon CV E2E");
    await admin.getByTestId("admin-desktop-hide-app:blog").click();

    const save = page.waitForResponse((r) => r.url().endsWith("/api/settings") && r.request().method() === "PATCH");
    await admin.getByTestId("desktop-save").click();
    const res = await save;
    expect(res.status(), await res.text()).toBe(200);
    const items = ((await res.json()) as { desktop: { items: Array<Record<string, unknown>> } }).desktop.items;
    const proj = items.find((i) => i.id === "app:projects")!;
    expect(proj, "app:projects non enregistré").toBeTruthy();
    expect(typeof proj.x).toBe("number");
    expect(typeof proj.y).toBe("number");
    expect(items.find((i) => i.id === "app:cv")).toMatchObject({ label: "Mon CV E2E" });
    expect(items.find((i) => i.id === "app:blog")).toMatchObject({ hidden: true });

    // Visiteur (contexte neuf, sans session) : réglages appliqués et stables après rechargement.
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, storageState: SEEN_STATE });
    const visitor = await ctx.newPage();
    await visitor.goto("/");
    const item = visitor.getByTestId("desktop-item-app:projects");
    await expect(item).toHaveAttribute("data-placed", "true");
    const placed = await box(item);
    await expect(visitor.getByTestId("desktop-icon-cv")).toContainText("Mon CV E2E");
    await expect(visitor.getByTestId("desktop-item-app:blog")).toHaveCount(0);
    await visitor.reload();
    await expect(item).toHaveAttribute("data-placed", "true");
    expect(await box(item), "la position fixée par l'admin doit être conservée").toEqual(placed);
    // Position cohérente avec les % enregistrés (tolérance : taille de l'icône).
    const vw = 1440;
    expect(Math.abs(placed.x - (Number(proj.x) / 100) * vw)).toBeLessThan(140);
    await ctx.close();

    // Rechargement admin : l'aperçu garde la position personnalisée.
    await page.reload();
    const admin2 = page.getByTestId("window-admin");
    await expect(admin2.getByTestId("admin-section-bureau")).toBeVisible();
    await expect(admin2.getByTestId("admin-desktop-preview-app:projects")).toHaveAttribute("data-custom", "true");
  });

  test("raccourci créé dans Admin > Bureau → visible sur le bureau du visiteur", async ({ page, browser }) => {
    const admin = await loginAdmin(page);
    await admin.getByTestId("admin-nav-bureau").click();
    await admin.getByTestId("desktop-shortcut-new").click();
    const row = admin.locator('[data-testid^="admin-desktop-shortcut-label-"]').last();
    const sid = (await row.getAttribute("data-testid"))!.replace("admin-desktop-shortcut-label-", "");
    await row.fill("Raccourci E2E");
    // Action par défaut : open-url "https://" (incomplète) → URL requise avant l'enregistrement.
    await admin.getByTestId(`admin-desktop-shortcut-url-${sid}`).fill("https://ressane.fr");
    const save = page.waitForResponse((r) => r.url().endsWith("/api/settings") && r.request().method() === "PATCH");
    await admin.getByTestId("desktop-save").click();
    expect((await save).status()).toBe(200);
    const ctx = await browser.newContext({ storageState: SEEN_STATE });
    const visitor = await ctx.newPage();
    await visitor.goto("/");
    await expect(visitor.getByTestId(`desktop-icon-shortcut-${sid}`)).toContainText("Raccourci E2E");
    await ctx.close();
  });
});

test.describe("QuickTime et Musique (v1.7 / v1.7.1)", () => {
  test.beforeEach(async () => {
    const api = await adminApi();
    await cleanupMedia(api);
    await api.dispose();
  });
  test.afterAll(async () => {
    const api = await adminApi();
    await cleanupMedia(api);
    await api.dispose();
  });

  test("QuickTime : vidéo publiée listée, lecture réelle (WebM VP9) ; brouillon absent", async ({ page }) => {
    const api = await adminApi();
    const url = await upload(api, "fond.webm", "video/webm");
    const poster = await upload(api, "poster.png", "image/png");
    const pub = await api.post("/api/videos", { data: { title: `${E2E} vidéo`, url, posterUrl: poster } });
    expect(pub.status(), await pub.text()).toBe(201);
    const v = (await pub.json()) as { id: number };
    const draft = (await (await api.post("/api/videos", { data: { title: `${E2E} brouillon`, url, published: false } })).json()) as { id: number };
    await api.dispose();

    await page.goto("/#/quicktime");
    const app = page.getByTestId("quicktime-app");
    await expect(app).toBeVisible();
    await expect(app.getByTestId(`quicktime-item-${v.id}`)).toBeVisible();
    await expect(app.getByTestId(`quicktime-item-${draft.id}`)).toHaveCount(0);
    await app.getByTestId(`quicktime-item-${v.id}`).click();
    const player = app.getByTestId("quicktime-player");
    await expect(player).toHaveAttribute("data-video-id", String(v.id));
    const video = player.locator("video");
    await expect(video).toHaveAttribute("controls", "");
    await video.evaluate((el: HTMLVideoElement) => {
      el.muted = true;
      return el.play();
    });
    await expect
      .poll(() => video.evaluate((el: HTMLVideoElement) => el.readyState >= 2 && el.currentTime > 0), { timeout: 15_000, message: "la vidéo ne joue pas" })
      .toBe(true);
    await expect(app.getByTestId("quicktime-fullscreen")).toBeVisible();
    await page.emulateMedia({ reducedMotion: "reduce" });
    await expectNoAxeViolations(page, "QuickTime", '[data-testid="window-quicktime"]');
  });

  test("Musique : une piste importée se lit (data-state playing, currentTime avance), pause ; Dock ; axe", async ({ page }) => {
    const api = await adminApi();
    const url = await upload(api, "piste.wav", "audio/wav");
    const created = await api.post("/api/tracks", { data: { title: `${E2E} piste`, artist: "Ressane", url, durationSec: 4 } });
    expect(created.status(), await created.text()).toBe(201);
    const t = (await created.json()) as { id: number };
    await api.dispose();

    await page.addInitScript(trackAudioElements);
    await page.goto("/");
    await page.getByTestId("dock-item-music").click();
    const app = page.getByTestId("music-app");
    await expect(app).toBeVisible();
    expect(new URL(page.url()).hash).toBe("#/musique");
    const track = app.locator(`[data-testid="music-track"][data-track-id="${t.id}"]`);
    await expect(track).toBeVisible();
    await track.click();
    const player = app.getByTestId("music-player");
    await expect(player).toHaveAttribute("data-state", "playing");
    await expect
      .poll(async () => Math.max(0, ...(await page.evaluate(audioState)).filter((a) => !a.paused).map((a) => a.t)), { timeout: 10_000, message: "l'audio n'avance pas" })
      .toBeGreaterThan(0.2);
    const playing = (await page.evaluate(audioState)).find((a) => !a.paused)!;
    expect(new URL(playing.src).pathname).toBe(url);
    await app.getByTestId("music-toggle").click();
    await expect(player).toHaveAttribute("data-state", "paused");
    await expect(page.locator('[data-testid^="spotify"]')).toHaveCount(0);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await expectNoAxeViolations(page, "Musique", '[data-testid="window-music"]');
  });
});

test.describe("Pastilles : nouvelles publications seulement (v1.7)", () => {
  test("1re visite : aucune ; nouveau projet → pastille Dock + bureau ; ouverture → disparaît (et après rechargement)", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByTestId("dock-item-projects")).toBeVisible();
    await page.waitForLoadState("networkidle");
    for (const id of ["dock-item-projects-badge", "dock-item-blog-badge", "desktop-icon-projects-badge", "desktop-icon-blog-badge", "dock-item-messages-badge", "dock-item-admin-badge"])
      await expect(page.getByTestId(id), `${id} à la 1re visite`).toHaveCount(0);

    const api = await adminApi();
    const slug = unique("pastille");
    expect((await api.post("/api/projects", { data: { title: "Projet pastille E2E", slug } })).status()).toBe(201);
    await page.reload();
    await expect(page.getByTestId("dock-item-projects-badge")).toBeVisible();
    await expect(page.getByTestId("desktop-icon-projects-badge")).toBeVisible();
    await expect(page.getByTestId("dock-item-projects-badge")).toContainText(/\d/);
    await expect(page.getByTestId("dock-item-blog-badge")).toHaveCount(0);

    await page.getByTestId("dock-item-projects").click();
    await expect(page.getByTestId("window-projects")).toBeVisible();
    await expect(page.getByTestId("dock-item-projects-badge")).toHaveCount(0);
    await expect(page.getByTestId("desktop-icon-projects-badge")).toHaveCount(0);
    await page.goto("/");
    await page.waitForLoadState("networkidle");
    await expect(page.getByTestId("dock-item-projects-badge")).toHaveCount(0);

    const list = ((await (await api.get("/api/projects?status=all")).json()) as { items: Array<{ id: number; slug: string }> }).items;
    const mine = list.find((p) => p.slug === slug);
    if (mine) await api.delete(`/api/projects/${mine.id}`);
    await api.dispose();
  });
});

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, test, type Page } from "@playwright/test";
import { DEFAULT_SETTINGS, patchSettings } from "./a11y-shared";
import { adminApi, loginAdmin } from "./helpers";

/**
 * Q16 — Fond vidéo (v1.6) avec de VRAIS fichiers générés par ffmpeg (tests/e2e/fixtures) :
 * fond.webm (VP9, lu par le Chromium de Playwright, sans codecs propriétaires), fond.mp4 (H.264 : upload seulement),
 * poster.png. Upload depuis Admin > Apparence → mode vidéo → la <video> joue ; poster ; repli.
 */
const fixture = (name: string) => readFileSync(fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url)));

async function reset() {
  const api = await adminApi();
  await patchSettings(api, { ...DEFAULT_SETTINGS, wallpaperVideoUrl: null, wallpaperVideoPosterUrl: null });
  await api.dispose();
}

async function uploadViaApi(name: string, mimeType: string): Promise<string> {
  const api = await adminApi();
  const res = await api.post("/api/uploads", { multipart: { file: { name, mimeType, buffer: fixture(name) } } });
  expect(res.status(), await res.text()).toBe(201);
  const body = (await res.json()) as { url: string };
  await api.dispose();
  return body.url;
}

async function expectVideoPlays(page: Page) {
  const video = page.getByTestId("wallpaper-video");
  await expect(video).toBeVisible();
  await expect
    .poll(() => video.evaluate((v: HTMLVideoElement) => v.readyState >= 2 && (v.currentTime > 0 || !v.paused)), {
      message: "la vidéo de fond ne joue pas (readyState ≥ 2 et lecture en cours)",
      timeout: 15_000,
    })
    .toBe(true);
  await expect(video).toHaveAttribute("data-playing", "true");
  const attrs = await video.evaluate((v: HTMLVideoElement) => ({ muted: v.muted, loop: v.loop, playsInline: v.playsInline }));
  expect(attrs).toEqual({ muted: true, loop: true, playsInline: true });
}

test.describe("Fond vidéo (v1.6)", () => {
  test.beforeEach(reset);
  test.afterAll(reset);

  test("Admin > Apparence : téléverser un WebM réel → mode vidéo appliqué sans rechargement, la vidéo joue, persistant", async ({ page }) => {
    const admin = await loginAdmin(page);
    await admin.getByTestId("admin-nav-apparence").click();
    await expect(admin.getByTestId("appearance-video")).toBeVisible();
    await expect(admin.getByTestId("appearance-video-input")).toHaveAttribute("accept", /video\/webm/);

    const upload = page.waitForResponse((r) => r.url().endsWith("/api/uploads"));
    await admin.getByTestId("appearance-video-input").setInputFiles({ name: "fond.webm", mimeType: "video/webm", buffer: fixture("fond.webm") });
    const up = await upload;
    expect(up.status(), await up.text()).toBe(201);
    expect(((await up.json()) as { kind: string }).kind).toBe("video");
    await expect(admin.getByTestId("appearance-video-error")).toHaveCount(0);

    await expect(page.getByTestId("wallpaper")).toHaveAttribute("data-mode", "video");
    await expectVideoPlays(page);

    await page.reload();
    await expect(page.getByTestId("wallpaper")).toHaveAttribute("data-mode", "video");
    await expectVideoPlays(page);
  });

  test("MP4 réel (H.264) accepté à l'upload (kind video)", async () => {
    const url = await uploadViaApi("fond.mp4", "video/mp4");
    expect(url).toMatch(/\.mp4$/);
  });

  test("vidéo en pause quand l'onglet est masqué, reprise au retour", async ({ page }) => {
    const url = await uploadViaApi("fond.webm", "video/webm");
    const api = await adminApi();
    await patchSettings(api, { wallpaperMode: "video", wallpaperVideoUrl: url });
    await api.dispose();
    await page.goto("/");
    await expectVideoPlays(page);
    const video = page.getByTestId("wallpaper-video");
    const setHidden = (hidden: boolean) =>
      page.evaluate((h) => {
        Object.defineProperty(document, "hidden", { configurable: true, get: () => h });
        Object.defineProperty(document, "visibilityState", { configurable: true, get: () => (h ? "hidden" : "visible") });
        document.dispatchEvent(new Event("visibilitychange"));
      }, hidden);
    await setHidden(true);
    await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.paused)).toBe(true);
    await setHidden(false);
    await expect.poll(() => video.evaluate((v: HTMLVideoElement) => !v.paused)).toBe(true);
  });

  test("reduced-motion avec poster : poster affiché, pas de lecture", async ({ page }) => {
    const video = await uploadViaApi("fond.webm", "video/webm");
    const poster = await uploadViaApi("poster.png", "image/png");
    const api = await adminApi();
    await patchSettings(api, { wallpaperMode: "video", wallpaperVideoUrl: video, wallpaperVideoPosterUrl: poster });
    await api.dispose();
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    await expect(page.getByTestId("wallpaper-video-poster")).toBeVisible();
    const playing = page.getByTestId("wallpaper-video");
    if (await playing.count()) {
      expect(await playing.evaluate((v: HTMLVideoElement) => v.paused)).toBe(true);
    }
  });

  test("lecture impossible (URL 404) avec poster → poster ; sans poster → retour à la scène par défaut", async ({ page }) => {
    const poster = await uploadViaApi("poster.png", "image/png");
    const api = await adminApi();
    await patchSettings(api, {
      wallpaperMode: "video",
      wallpaperVideoUrl: "/uploads/inexistante-0000.webm",
      wallpaperVideoPosterUrl: poster,
    });
    await page.goto("/");
    await expect(page.getByTestId("wallpaper-video-poster")).toBeVisible({ timeout: 15_000 });

    await patchSettings(api, { wallpaperVideoPosterUrl: null });
    await api.dispose();
    await page.reload();
    await expect(page.getByTestId("wallpaper")).toHaveAttribute("data-mode", "scene", { timeout: 15_000 });
    await expect(page.getByTestId("wallpaper-scene-root")).toHaveAttribute("data-scene", "city-night");
  });

  test("poster : téléversé puis retiré depuis l'Admin", async ({ page }) => {
    const url = await uploadViaApi("fond.webm", "video/webm");
    const api = await adminApi();
    await patchSettings(api, { wallpaperMode: "video", wallpaperVideoUrl: url });
    const admin = await loginAdmin(page);
    await admin.getByTestId("admin-nav-apparence").click();
    const up = page.waitForResponse((r) => r.url().endsWith("/api/uploads"));
    await admin.getByTestId("appearance-video-poster-input").setInputFiles({ name: "poster.png", mimeType: "image/png", buffer: fixture("poster.png") });
    expect((await up).status()).toBe(201);
    await expect.poll(async () => (await (await api.get("/api/settings")).json()).wallpaperVideoPosterUrl).toMatch(/^\/uploads\//);
    await admin.getByTestId("appearance-video-poster-reset").click();
    await expect.poll(async () => (await (await api.get("/api/settings")).json()).wallpaperVideoPosterUrl).toBeNull();
    await api.dispose();
  });
});

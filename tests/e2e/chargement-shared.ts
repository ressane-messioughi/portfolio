import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { expect, type Page, type TestInfo } from "@playwright/test";
import { adminApi } from "./helpers";

/**
 * Chargement « un seul fond » et ouverture des apps (correctifs flash / fluidité).
 * Fonctions partagées entre le bureau (chargement.spec.ts, ouverture.spec.ts) et le mobile (*.mobile.spec.ts).
 */

const fixture = (name: string) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url));

type SettingsSnapshot = {
  wallpaperMode: string;
  wallpaperImageUrl: string | null;
  photoWidget: { imageUrl: string | null };
};

/** Choisit dans l'admin une image de fond et une photo de widget (uploadées) ; renvoie la restauration. */
export async function chooseAdminMedia() {
  const api = await adminApi();
  const before = (await (await api.get("/api/settings")).json()) as SettingsSnapshot;
  const upload = async () => {
    const res = await api.post("/api/uploads", { multipart: { file: { name: "poster.png", mimeType: "image/png", buffer: fixture("poster.png") } } });
    expect(res.status(), await res.text()).toBe(201);
    return ((await res.json()) as { url: string }).url;
  };
  const wallpaper = await upload();
  const photo = await upload();
  const r = await api.patch("/api/settings", { data: { wallpaperMode: "image", wallpaperImageUrl: wallpaper, photoWidget: { imageUrl: photo } } });
  expect(r.status(), await r.text()).toBe(200);
  await api.dispose();
  return {
    wallpaper,
    photo,
    restore: async () => {
      const a = await adminApi();
      await a.patch("/api/settings", {
        data: { wallpaperMode: before.wallpaperMode, wallpaperImageUrl: before.wallpaperImageUrl, photoWidget: { imageUrl: before.photoWidget.imageUrl } },
      });
      await a.dispose();
    },
  };
}

/** Réseau ralenti sur ce qui décide du fond : réglages et médias /uploads arrivent ~1,2 s après le reste. */
export async function slowSettingsAndUploads(page: Page, delayMs = 1200) {
  await page.route(/\/api\/settings(\?|$)|\/uploads\//, async (route) => {
    await new Promise((r) => setTimeout(r, delayMs));
    await route.continue();
  });
}

/**
 * Script d'init : note chaque instant (ms depuis la navigation) où la scène par défaut est dans le DOM
 * (`wallpaper-scene-root` ou `wallpaper[data-mode=scene]`) et chaque <img> affichant le portrait par défaut (/assets/…avatar…).
 */
export function installLoadObserver() {
  const w = window as unknown as { __load: { scene: number[]; avatar: string[] } };
  w.__load = { scene: [], avatar: [] };
  const check = () => {
    const t = Math.round(performance.now());
    if (w.__load.scene.length < 50 && document.querySelector('[data-testid="wallpaper-scene-root"], [data-testid="wallpaper"][data-mode="scene"]')) w.__load.scene.push(t);
    for (const img of document.querySelectorAll("img")) {
      const s = img.currentSrc || img.getAttribute("src") || "";
      if (/\/assets\/(_v\/)?avatar/i.test(s) && w.__load.avatar.length < 50) w.__load.avatar.push(`${t} ms ${s.replace(location.origin, "")}`);
    }
  };
  new MutationObserver(check).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ["data-mode", "src", "srcset"] });
  const tick = () => {
    check();
    if (performance.now() < 15_000) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

/** Captures à intervalles réguliers pendant le chargement (pièces jointes du rapport), jusqu'à `done()` ou `maxMs`. */
export async function captureDuringLoad(page: Page, info: TestInfo, done: () => Promise<boolean>, everyMs = 150, maxMs = 8000) {
  const start = Date.now();
  let i = 0;
  while (Date.now() - start < maxMs) {
    const shot = await page.screenshot({ animations: "allow" }).catch(() => null);
    if (shot) await info.attach(`chargement-${String(i++).padStart(2, "0")}-${Date.now() - start}ms.png`, { body: shot, contentType: "image/png" });
    if (await done().catch(() => false)) break;
    await page.waitForTimeout(everyMs);
  }
  return i;
}

export const loadObservations = (page: Page) => page.evaluate(() => (window as unknown as { __load: { scene: number[]; avatar: string[] } }).__load);

/**
 * Script d'init : temps entre le dernier clic (capture, avant React) et la 1re image où l'élément `window.__openSel`
 * est rendu (boîte non vide), et si l'animation d'ouverture est alors en cours (opacité/transform non finaux ou WAAPI).
 */
export function installOpenProbe() {
  type Probe = { click: number; first: number; anim: boolean; state: string };
  const w = window as unknown as { __open: Probe; __openSel: string };
  w.__open = { click: 0, first: 0, anim: false, state: "" };
  document.addEventListener("click", () => (w.__open = { click: performance.now(), first: 0, anim: false, state: "" }), true);
  const tick = () => {
    const o = w.__open;
    if (o.click && !o.first && w.__openSel) {
      const el = document.querySelector<HTMLElement>(w.__openSel);
      const b = el?.getBoundingClientRect();
      if (el && b && b.width > 0 && b.height > 0) {
        o.first = performance.now();
        const cs = getComputedStyle(el);
        const identity = cs.transform === "none" || cs.transform === "matrix(1, 0, 0, 1, 0, 0)";
        o.anim = el.getAnimations().length > 0 || Number(cs.opacity) < 1 || !identity;
        o.state = `opacity=${cs.opacity} transform=${cs.transform}`;
      }
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

/** Ouvre une app via `open()` (clic/tap) et renvoie le délai clic → 1re image animée. */
export async function measureOpen(page: Page, selector: string, open: () => Promise<void>) {
  await page.evaluate((sel) => ((window as unknown as { __openSel: string }).__openSel = sel), selector);
  await open();
  await expect(page.locator(selector)).toBeVisible();
  await expect.poll(() => page.evaluate(() => (window as unknown as { __open: { first: number } }).__open.first)).toBeGreaterThan(0);
  const o = await page.evaluate(() => (window as unknown as { __open: { click: number; first: number; anim: boolean; state: string } }).__open);
  return { delay: Math.round(o.first - o.click), anim: o.anim, state: o.state };
}

// ————— Visite suivante avec cache (settings_cache + wallpaper_shell_*) —————

export type Rgb = readonly [number, number, number];
export const MAGENTA: Rgb = [208, 32, 144];
export const GREEN: Rgb = [32, 176, 96];

/** Image unie (1600×1000) envoyée comme fond d'écran ; renvoie son URL /uploads. */
export async function uploadSolid(color: Rgb) {
  const sharp = (await import("sharp")).default;
  const buffer = await sharp({ create: { width: 1600, height: 1000, channels: 3, background: { r: color[0], g: color[1], b: color[2] } } }).png().toBuffer();
  const api = await adminApi();
  const res = await api.post("/api/uploads", { multipart: { file: { name: "fond-uni.png", mimeType: "image/png", buffer } } });
  expect(res.status(), await res.text()).toBe(201);
  const url = ((await res.json()) as { url: string }).url;
  await api.dispose();
  return url;
}

/** Règle le fond image ; renvoie la restauration de l'état précédent. */
export async function setWallpaperImage(url: string) {
  const api = await adminApi();
  const before = (await (await api.get("/api/settings")).json()) as SettingsSnapshot;
  const r = await api.patch("/api/settings", { data: { wallpaperMode: "image", wallpaperImageUrl: url } });
  expect(r.status(), await r.text()).toBe(200);
  await api.dispose();
  return async () => {
    const a = await adminApi();
    await a.patch("/api/settings", { data: { wallpaperMode: before.wallpaperMode, wallpaperImageUrl: before.wallpaperImageUrl } });
    await a.dispose();
  };
}

/** 1re visite : attend que le fond choisi soit peint et que le cache (settings_cache, wallpaper_shell_<variant>) soit écrit. */
export async function firstVisitFillsCache(page: Page, variant: "desktop" | "mobile") {
  await page.goto("/");
  await expect(page.getByTestId("wallpaper-image").last()).toHaveAttribute("data-loaded", "true");
  await expect
    .poll(() => page.evaluate((v) => [localStorage.getItem("settings_cache"), localStorage.getItem(`wallpaper_shell_${v}`)].every(Boolean), variant), {
      message: `settings_cache et wallpaper_shell_${variant} écrits`,
    })
    .toBe(true);
  return page.evaluate((v) => JSON.parse(localStorage.getItem(`wallpaper_shell_${v}`) ?? "null") as unknown, variant);
}

/** Captures (échelle CSS) depuis le tout début de la navigation jusqu'au fond définitif peint (+ `settleMs`). */
export async function capturesFromCommit(page: Page, info: TestInfo, settleMs = 1200, maxMs = 9000) {
  await page.goto("/", { waitUntil: "commit" });
  const shots: { t: number; buf: Buffer }[] = [];
  const start = Date.now();
  let doneAt = 0;
  while (Date.now() - start < maxMs) {
    const buf = await page.screenshot({ scale: "css", animations: "allow" }).catch(() => null);
    if (buf) shots.push({ t: Date.now() - start, buf });
    if (!doneAt && (await page.getByTestId("wallpaper-image").last().getAttribute("data-loaded", { timeout: 50 }).catch(() => null)) === "true") doneAt = Date.now();
    if (doneAt && Date.now() - doneAt > settleMs) break;
  }
  const dir = info.outputPath("captures");
  mkdirSync(dir, { recursive: true });
  for (const [i, s] of shots.entries()) {
    const name = `capture-${String(i).padStart(2, "0")}-${s.t}ms.png`;
    writeFileSync(`${dir}/${name}`, s.buf);
    await info.attach(name, { body: s.buf, contentType: "image/png" });
  }
  expect(doneAt, "fond définitif jamais peint").toBeGreaterThan(0);
  return shots;
}

const dist = (a: Rgb, b: Rgb) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

async function pixels(buf: Buffer) {
  const sharp = (await import("sharp")).default;
  const { data, info } = await sharp(buf).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  return (x: number, y: number): Rgb => {
    const i = (Math.min(info.height - 1, y) * info.width + Math.min(info.width - 1, x)) * 3;
    return [data[i], data[i + 1], data[i + 2]];
  };
}

/** Points d'une grille 16×10 où la dernière capture montre `color` à ±12 : fond pur, hors interface et hors verre translucide. */
export async function wallpaperPoints(last: Buffer, color: Rgb, tol = 12) {
  const sharp = (await import("sharp")).default;
  const { width, height } = await sharp(last).metadata();
  const px = await pixels(last);
  const pts: [number, number][] = [];
  for (let gx = 1; gx < 16; gx++)
    for (let gy = 1; gy < 10; gy++) {
      const p: [number, number] = [Math.round((gx * width!) / 16), Math.round((gy * height!) / 10)];
      if (dist(px(...p), color) <= tol) pts.push(p);
    }
  return pts;
}

/**
 * Pour chaque capture et chaque point : position sur le segment ancien→nouveau (0 = ancien, 1 = nouveau) et écart au segment.
 * Un écart > tol = un 3e état (dégradé, noir, autre fond…).
 */
export async function fadeTrack(shots: { t: number; buf: Buffer }[], pts: [number, number][], from: Rgb, to: Rgb) {
  const seg: Rgb = [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
  const len2 = seg[0] ** 2 + seg[1] ** 2 + seg[2] ** 2 || 1;
  const out: { t: number; alpha: number[]; off: number[] }[] = [];
  for (const s of shots) {
    const px = await pixels(s.buf);
    const alpha: number[] = [];
    const off: number[] = [];
    for (const p of pts) {
      const c = px(...p);
      const a = len2 === 1 ? 0 : Math.max(0, Math.min(1, ((c[0] - from[0]) * seg[0] + (c[1] - from[1]) * seg[1] + (c[2] - from[2]) * seg[2]) / len2));
      alpha.push(a);
      off.push(dist(c, [from[0] + a * seg[0], from[1] + a * seg[1], from[2] + a * seg[2]]));
    }
    out.push({ t: s.t, alpha, off });
  }
  return out;
}

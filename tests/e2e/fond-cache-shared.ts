import { expect, type Page, type TestInfo } from "@playwright/test";
import { capturesFromCommit, fadeTrack, firstVisitFillsCache, GREEN, MAGENTA, setWallpaperImage, uploadSolid, wallpaperPoints } from "./chargement-shared";

const TOL = 45;

/** Visite suivante, cache à jour : dès la 1re capture, le fond est celui en cache (image ou LQIP), sans autre état. */
export async function cachedVisit(page: Page, info: TestInfo, variant: "desktop" | "mobile") {
  const restore = await setWallpaperImage(await uploadSolid(MAGENTA));
  try {
    const shell = await firstVisitFillsCache(page, variant);
    info.annotations.push({ type: "wallpaper_shell", description: JSON.stringify(shell).slice(0, 200) });
    // Les réglages arrivent tard : le fond ne peut venir que du cache.
    await page.route(/\/api\/settings(\?|$)/, async (r) => (await new Promise((res) => setTimeout(res, 1200)), r.continue()));
    const shots = await capturesFromCommit(page, info);
    const pts = await wallpaperPoints(shots.at(-1)!.buf, MAGENTA);
    expect(pts.length, "points de fond visibles dans la capture finale").toBeGreaterThanOrEqual(6);
    const track = await fadeTrack(shots, pts, MAGENTA, MAGENTA);
    const bad = track
      .map((f, i) => ({ i, t: f.t, n: f.off.filter((o) => o > TOL).length, max: Math.round(Math.max(...f.off)) }))
      .filter((f) => f.n > 0);
    expect(bad, `captures (sur ${shots.length}) où le fond n'est pas celui en cache (écart RVB > ${TOL})`).toEqual([]);
  } finally {
    await restore();
  }
}

/** Cache périmé (l'admin a changé de fond) : ancien fond → un seul fondu → nouveau fond, sans 3e état ni retour arrière. */
export async function staleVisit(page: Page, info: TestInfo, variant: "desktop" | "mobile") {
  const restore = await setWallpaperImage(await uploadSolid(MAGENTA));
  try {
    await firstVisitFillsCache(page, variant);
    await setWallpaperImage(await uploadSolid(GREEN));
    await page.route(/\/api\/settings(\?|$)/, async (r) => (await new Promise((res) => setTimeout(res, 1200)), r.continue()));
    const shots = await capturesFromCommit(page, info, 1800);
    const pts = await wallpaperPoints(shots.at(-1)!.buf, GREEN);
    expect(pts.length, "points de fond visibles dans la capture finale").toBeGreaterThanOrEqual(6);
    const track = await fadeTrack(shots, pts, MAGENTA, GREEN);
    const third = track
      .map((f, i) => ({ i, t: f.t, n: f.off.filter((o) => o > TOL).length, max: Math.round(Math.max(...f.off)) }))
      .filter((f) => f.n > 0);
    expect(third, `captures (sur ${shots.length}) montrant un 3e état (ni ancien, ni nouveau, ni mélange des deux)`).toEqual([]);
    // Un seul fondu : la part du nouveau fond ne redescend jamais (tolérance 0,15).
    const mean = track.map((f) => f.alpha.reduce((a, b) => a + b, 0) / f.alpha.length);
    const back = mean.flatMap((m, i) => (i > 0 && m < Math.max(...mean.slice(0, i)) - 0.15 ? [`#${i} ${track[i].t} ms : ${m.toFixed(2)}`] : []));
    expect(back, `retour vers l'ancien fond (progression ${mean.map((m) => m.toFixed(2)).join(" ")})`).toEqual([]);
    expect(mean[0], "1re capture : l'ancien fond en cache").toBeLessThan(0.15);
    expect(mean.at(-1)!, "dernière capture : le nouveau fond").toBeGreaterThan(0.85);
  } finally {
    await restore();
  }
}

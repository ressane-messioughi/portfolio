import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import AxeBuilder from "@axe-core/playwright";
import { expect, type APIRequestContext, type Page } from "@playwright/test";

/** Règles WCAG 2.1 niveaux A + AA. */
export const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];

/** Lance axe-core et échoue avec une liste lisible des violations (règle, impact, cibles). */
export async function expectNoAxeViolations(page: Page, label: string, include?: string, exclude?: string[]) {
  let builder = new AxeBuilder({ page }).withTags(WCAG_TAGS);
  if (include) builder = builder.include(include);
  for (const sel of exclude ?? []) builder = builder.exclude(sel);
  // axe ouvre une page annexe pour assembler les frames ; si le contexte la refuse (Protocol error), repli en mode legacy.
  const { violations } = await builder.analyze().catch(() => builder.setLegacyMode(true).analyze());
  const summary = violations.map((v) => ({
    rule: v.id,
    impact: v.impact,
    help: v.help,
    targets: v.nodes.slice(0, 6).map((n) => `${n.target.join(" ")}${n.failureSummary ? ` — ${n.failureSummary.split("\n").slice(1).join(" ").trim().slice(0, 140)}` : ""}`),
    count: v.nodes.length,
  }));
  expect(summary, `violations axe WCAG 2.1 AA — ${label}`).toEqual([]);
}

/** Identifiants de scènes animées déclarés par le client (API §6 bis : client/src/wallpaper/scenes.ts). */
export function sceneIds(): string[] {
  const root = fileURLToPath(new URL("../..", import.meta.url));
  const candidates = ["client/src/wallpaper/scenes.ts", "client/src/wallpaper/scenes.tsx", "client/src/three/scenes/index.ts"];
  for (const rel of candidates) {
    const file = path.join(root, rel);
    if (!existsSync(file)) continue;
    const ids = [...readFileSync(file, "utf8").matchAll(/\bid:\s*["'`]([a-z0-9-]{1,40})["'`]/g)].map((m) => m[1]);
    if (ids.length) return [...new Set(ids)];
  }
  return ["city-night"];
}

export const DEFAULT_SETTINGS = {
  wallpaperMode: "scene",
  wallpaperScene: "city-night",
  wallpaperImageUrl: null,
  avatarUrl: null,
  photoWidget: { enabled: true, imageUrl: null, size: "medium" },
  headline: {
    enabled: true,
    title: "Ressane Messioughi",
    subtitle: "Développeur Web Junior · React · Node.js · Express",
  },
  widgets: { calendar: true },
} as const;

export async function patchSettings(api: APIRequestContext, data: Record<string, unknown>) {
  const res = await api.patch("/api/settings", { data });
  expect(res.status(), await res.text()).toBe(200);
  return res.json();
}

/** Génère un PNG uni (couleur CSS) dans le navigateur et le téléverse ; renvoie son URL /uploads/…. */
export async function uploadSolidPng(page: Page, api: APIRequestContext, color: string): Promise<string> {
  const base64 = await page.evaluate((fill) => {
    const c = document.createElement("canvas");
    c.width = 320;
    c.height = 200;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = fill;
    ctx.fillRect(0, 0, c.width, c.height);
    return c.toDataURL("image/png").split(",")[1];
  }, color);
  const res = await api.post("/api/uploads", {
    multipart: { file: { name: "fond.png", mimeType: "image/png", buffer: Buffer.from(base64, "base64") } },
  });
  expect(res.status(), await res.text()).toBe(201);
  return ((await res.json()) as { url: string }).url;
}

/**
 * Contraste effectif d'un texte posé sur un fond non uni (scène animée, image) : axe ne sait pas le calculer
 * (résultat « incomplete »). On capture la zone avec le texte transparent (fond + halo seuls) puis avec le texte,
 * on garde les pixels du glyphe (ceux qui changent) et on calcule le contraste couleur du texte / fond réel en
 * chacun d'eux. Renvoie le 5e centile (les 5 % de pixels les plus défavorables).
 */
export async function measureTextContrast(page: Page, selector: string): Promise<{ p5: number; median: number; pixels: number }> {
  const el = page.locator(selector).first();
  await expect(el).toBeVisible();
  const box = (await el.boundingBox())!;
  const clip = { x: Math.max(0, box.x - 2), y: Math.max(0, box.y - 2), width: box.width + 4, height: box.height + 4 };
  const color = await el.evaluate((node) => getComputedStyle(node).color);

  // Texte masqué sur l'élément ET ses descendants (!important : classes utilitaires), halo/fond conservés.
  await el.evaluate((node) => {
    node.setAttribute("data-qa-hide-text", "");
    const style = document.createElement("style");
    style.id = "qa-hide-text";
    style.textContent =
      "[data-qa-hide-text], [data-qa-hide-text] * { color: transparent !important; -webkit-text-fill-color: transparent !important; }";
    document.head.append(style);
  });
  const bg = (await page.screenshot({ clip, animations: "disabled" })).toString("base64");
  await el.evaluate((node) => {
    node.removeAttribute("data-qa-hide-text");
    document.getElementById("qa-hide-text")?.remove();
  });
  const fg = (await page.screenshot({ clip, animations: "disabled" })).toString("base64");

  return page.evaluate(
    async ({ bg, fg, color }) => {
      const decode = async (b64: string) => {
        const blob = await (await fetch(`data:image/png;base64,${b64}`)).blob();
        const bmp = await createImageBitmap(blob);
        const c = new OffscreenCanvas(bmp.width, bmp.height);
        const ctx = c.getContext("2d")!;
        ctx.drawImage(bmp, 0, 0);
        return ctx.getImageData(0, 0, bmp.width, bmp.height).data;
      };
      const [a, b] = await Promise.all([decode(bg), decode(fg)]);
      const lin = (v: number) => {
        const s = v / 255;
        return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
      };
      const lum = (r: number, g: number, bl: number) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(bl);
      // Couleur calculée quelconque (rgb, oklab… : Tailwind v4) → sRGB 8 bits + alpha via un canvas.
      const probe = new OffscreenCanvas(1, 1).getContext("2d")!;
      probe.fillStyle = color;
      probe.fillRect(0, 0, 1, 1);
      const [tr, tg, tb, ta] = probe.getImageData(0, 0, 1, 1).data;
      const alpha = ta / 255;
      const ratios: number[] = [];
      for (let i = 0; i < a.length; i += 4) {
        const diff = Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]);
        if (diff < 200) continue; // pixel hors glyphe (ou anti-crénelage faible)
        // Couleur effective du texte = texte (alpha) composé sur le fond réel du pixel.
        const mix = (t: number, bgc: number) => alpha * t + (1 - alpha) * bgc;
        const lt = lum(mix(tr, a[i]), mix(tg, a[i + 1]), mix(tb, a[i + 2]));
        const lb = lum(a[i], a[i + 1], a[i + 2]);
        const [hi, lo] = lt > lb ? [lt, lb] : [lb, lt];
        ratios.push((hi + 0.05) / (lo + 0.05));
      }
      ratios.sort((x, y) => x - y);
      const at = (q: number) => (ratios.length ? ratios[Math.min(ratios.length - 1, Math.floor(ratios.length * q))] : 0);
      return { p5: Number(at(0.05).toFixed(2)), median: Number(at(0.5).toFixed(2)), pixels: ratios.length };
    },
    { bg, fg, color },
  );
}

/**
 * Apps déclarées dans client/src/apps/registry.ts (id + hashSlug + requiresAuth), pour que l'audit couvre
 * automatiquement toute nouvelle app (Terminal, Safari, Aperçu… en v1.6).
 */
export function registryApps(): Array<{ id: string; hash: string; requiresAuth: boolean }> {
  const root = fileURLToPath(new URL("../..", import.meta.url));
  const src = readFileSync(path.join(root, "client/src/apps/registry.ts"), "utf8");
  const blocks = src.split(/\n\s{2}\{\s*\n/).slice(1);
  const out: Array<{ id: string; hash: string; requiresAuth: boolean }> = [];
  for (const b of blocks) {
    const id = b.match(/\bid:\s*"([a-z0-9-]+)"/)?.[1];
    const hash = b.match(/\bhashSlug:\s*"([a-z0-9-]+)"/)?.[1];
    if (id && hash) out.push({ id, hash, requiresAuth: /\brequiresAuth:\s*true/.test(b) });
  }
  return out;
}

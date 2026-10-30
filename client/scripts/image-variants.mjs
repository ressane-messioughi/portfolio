#!/usr/bin/env node
/**
 * Variantes statiques des images de public/assets (F43) : WebP 480 et 960 px de large, dans public/assets/_v/,
 * plus la table src/content/assetVariants.ts lue par ResponsiveImage. Pas d'agrandissement : une cible plus
 * large que l'original est ré-encodée à la largeur d'origine (WebP q78, plus léger). Incrémental.
 * Lancé par `npm run images` et avant chaque build (prebuild). Sans sharp, conserve l'existant.
 */
import { mkdir, readdir, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const assetsDir = path.join(root, "public", "assets");
const outDir = path.join(assetsDir, "_v");
const tableFile = path.join(root, "src", "content", "assetVariants.ts");
const WIDTHS = [480, 960];
const IMAGE = /\.(webp|png|jpe?g)$/i;

let sharp;
try {
  sharp = (await import("sharp")).default;
} catch {
  console.warn("[images] sharp introuvable : variantes existantes conservées.");
  process.exit(0);
}

async function listImages(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (full !== outDir) files.push(...(await listImages(full)));
    } else if (IMAGE.test(entry.name)) {
      files.push(full);
    }
  }
  return files.sort();
}

const mtime = async (file) => {
  try {
    return (await stat(file)).mtimeMs;
  } catch {
    return 0;
  }
};

const toUrl = (file) => "/" + path.relative(path.join(root, "public"), file).split(path.sep).join("/");

const table = {};
let generated = 0;
for (const file of await listImages(assetsDir)) {
  const { width = 0 } = await sharp(file).metadata();
  const ext = path.extname(file).slice(1).toLowerCase();
  // avatar.png et avatar.webp ne doivent pas produire la même variante.
  const rel = path.relative(assetsDir, file).replace(IMAGE, "") + (ext === "webp" ? "" : `-${ext}`);
  const original = toUrl(file);
  const urls = {};
  let previous = 0;
  for (const target of WIDTHS) {
    if (width <= previous) break;
    previous = target;
    const out = path.join(outDir, `${rel}-w${target}.webp`);
    if ((await mtime(out)) < (await mtime(file))) {
      await mkdir(path.dirname(out), { recursive: true });
      await sharp(file)
        .resize({ width: Math.min(width, target) })
        .webp({ quality: 78, effort: 5 })
        .toFile(out);
      generated += 1;
    }
    // Un ré-encodage plus lourd que l'original ne sert à rien : l'original est servi à sa place.
    urls[target] = (await stat(out)).size < (await stat(file)).size ? toUrl(out) : original;
  }
  if (!urls[480] || urls[480] === original) continue; // rien à gagner
  table[original] = { w480: urls[480], w960: urls[960] ?? original, w1600: original };
}

const body = Object.entries(table)
  .map(([url, v]) => `  "${url}": {\n    w480: "${v.w480}",\n    w960: "${v.w960}",\n    w1600: "${v.w1600}",\n  },\n`)
  .join("");
await writeFile(
  tableFile,
  `// Généré par scripts/image-variants.mjs (npm run images) : ne pas modifier à la main.\n` +
    `import type { ImageVariants } from "@/api/types";\n\n` +
    `/** Variantes WebP 480/960 des images de public/assets (w1600 = original). */\n` +
    `export const ASSET_VARIANTS: Record<string, ImageVariants> = {\n${body}};\n`,
);
console.log(`[images] ${Object.keys(table).length} images, ${generated} variante(s) générée(s).`);

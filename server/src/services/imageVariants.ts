import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";

/** API v1.8.1 §3 bis — variantes WebP d'une image importée. */
export type ImageVariants = { w480: string; w960: string; w1600: string };

export const VARIANT_WIDTHS = [480, 960, 1600] as const;
/** Au-delà : 400 sur `file` (protection mémoire/CPU). */
export const MAX_IMAGE_PIXELS = 40_000_000;
export const TOO_MANY_PIXELS_MESSAGE = "Image trop grande (40 mégapixels maximum).";

/** Originaux pouvant avoir des variantes (GIF exclu : animations). */
const ORIGINAL = /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.(jpg|jpeg|png|webp|avif)$/i;

export class TooManyPixelsError extends Error {}

/** Nom de fichier de la variante : `<uuid>-w<largeur>.webp`. */
export const variantFilename = (uuid: string, width: number): string => `${uuid}-w${width}.webp`;

/** "abc.png" → uuid si c'est un original éligible, sinon null. */
export function originalUuid(filename: string): string | null {
  return ORIGINAL.exec(filename)?.[1]?.toLowerCase() ?? null;
}

const SHARP_OPTIONS = { limitInputPixels: false, failOn: "error" } as const;

async function assertPixels(input: string | Buffer): Promise<void> {
  const { width, height } = await sharp(input, SHARP_OPTIONS).metadata();
  if (!width || !height) throw new Error("dimensions illisibles");
  if (width * height > MAX_IMAGE_PIXELS) throw new TooManyPixelsError(TOO_MANY_PIXELS_MESSAGE);
}

/** Génère les 3 variantes WebP (jamais agrandies) à partir d'un original déjà normalisé. Écriture atomique. */
export async function writeVariants(source: string | Buffer, dir: string, uuid: string): Promise<void> {
  for (const width of VARIANT_WIDTHS) {
    const target = path.join(dir, variantFilename(uuid, width));
    const tmp = `${target}.tmp`;
    await sharp(source, SHARP_OPTIONS).rotate().resize({ width, withoutEnlargement: true }).webp({ quality: 80 }).toFile(tmp);
    await fs.promises.rename(tmp, target);
  }
}

/** GIF animé : toutes images cumulées (protection mémoire/CPU). */
export const MAX_GIF_TOTAL_PIXELS = 5 * MAX_IMAGE_PIXELS;

/**
 * GIF (sécurité) : réencodé avec toutes ses images, sans métadonnées ni octets annexes (pas de polyglotte), sans
 * variantes. Lève `TooManyPixelsError` au-delà de 40 MP par image ou 200 MP cumulés. Renvoie la nouvelle taille.
 */
export async function processUploadedGif(filePath: string): Promise<number> {
  const meta = await sharp(filePath, { ...SHARP_OPTIONS, animated: true }).metadata();
  const frameHeight = meta.pageHeight ?? meta.height;
  if (!meta.width || !frameHeight || !meta.height) throw new Error("dimensions illisibles");
  if (meta.width * frameHeight > MAX_IMAGE_PIXELS || meta.width * meta.height > MAX_GIF_TOTAL_PIXELS) {
    throw new TooManyPixelsError(TOO_MANY_PIXELS_MESSAGE);
  }
  const normalized = await sharp(filePath, { ...SHARP_OPTIONS, animated: true }).gif().toBuffer();
  const tmp = `${filePath}.tmp`;
  await fs.promises.writeFile(tmp, normalized);
  await fs.promises.rename(tmp, filePath);
  return normalized.length;
}

/**
 * Upload : réécrit l'original dans son format (orientation EXIF appliquée, métadonnées retirées — sharp ne les
 * recopie pas sans `withMetadata`), puis génère les variantes. Renvoie la nouvelle taille de l'original.
 * Lève `TooManyPixelsError` au-delà de 40 MP (le fichier est laissé à l'appelant, qui le supprime).
 */
export async function processUploadedImage(filePath: string): Promise<number> {
  await assertPixels(filePath);
  const dir = path.dirname(filePath);
  const uuid = originalUuid(path.basename(filePath));
  const normalized = await sharp(filePath, SHARP_OPTIONS).rotate().toBuffer();
  const tmp = `${filePath}.tmp`;
  await fs.promises.writeFile(tmp, normalized);
  await fs.promises.rename(tmp, filePath);
  if (uuid) await writeVariants(normalized, dir, uuid);
  return normalized.length;
}

/** Supprime les variantes éventuellement écrites (échec en cours de traitement). */
export async function removeVariants(dir: string, uuid: string): Promise<void> {
  await Promise.all(
    VARIANT_WIDTHS.map(async (w) => {
      const file = path.join(dir, variantFilename(uuid, w));
      await fs.promises.rm(file, { force: true });
      await fs.promises.rm(`${file}.tmp`, { force: true });
    }),
  );
}

export type VariantResolver = {
  /** Variantes d'une URL `/uploads/<uuid>.<ext>` si les 3 fichiers existent, sinon null. */
  forUrl(url: string | null | undefined): ImageVariants | null;
  /** `imageVariants` d'un objet exposé : clé = URL telle qu'elle apparaît dans l'objet. */
  collect(urls: Iterable<string | null | undefined>): Record<string, ImageVariants>;
};

export const NO_VARIANTS: VariantResolver = { forUrl: () => null, collect: () => ({}) };

export function createVariantResolver(uploadDir: string): VariantResolver {
  // Fichiers immuables (UUID) : un résultat positif est mémorisé ; un négatif est revérifié (backfill possible).
  const known = new Map<string, ImageVariants>();

  function forUrl(url: string | null | undefined): ImageVariants | null {
    if (!url || !url.startsWith("/uploads/")) return null;
    const cached = known.get(url);
    if (cached) return cached;
    const filename = url.slice("/uploads/".length);
    if (filename.includes("/")) return null;
    const uuid = originalUuid(filename);
    if (!uuid) return null;
    const names = VARIANT_WIDTHS.map((w) => variantFilename(uuid, w));
    if (!names.every((n) => fs.existsSync(path.join(uploadDir, n)))) return null;
    const variants: ImageVariants = {
      w480: `/uploads/${names[0]}`,
      w960: `/uploads/${names[1]}`,
      w1600: `/uploads/${names[2]}`,
    };
    known.set(url, variants);
    return variants;
  }

  return {
    forUrl,
    collect(urls) {
      const out: Record<string, ImageVariants> = {};
      for (const url of urls) {
        if (!url || out[url]) continue;
        const v = forUrl(url);
        if (v) out[url] = v;
      }
      return out;
    },
  };
}

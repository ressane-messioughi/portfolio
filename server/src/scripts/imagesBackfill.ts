import fs from "node:fs";
import path from "node:path";
import { ConfigError, loadConfigFromProcessEnv } from "../config/env.js";
import { VARIANT_WIDTHS, originalUuid, removeVariants, variantFilename, writeVariants } from "../services/imageVariants.js";

/**
 * `npm run images:backfill -w server` (API v1.8.1 §3 bis) : génère les variantes WebP manquantes des images
 * existantes de UPLOAD_DIR. Idempotent ; les originaux ne sont JAMAIS modifiés (orientation EXIF appliquée
 * aux seules variantes). GIF et fichiers non issus d'un upload (<uuid>.<ext>) ignorés.
 */
let uploadDir: string;
try {
  uploadDir = loadConfigFromProcessEnv().uploadDir;
} catch (err) {
  if (err instanceof ConfigError) {
    process.stderr.write(`Configuration invalide :\n  - ${err.issues.join("\n  - ")}\n`);
    process.exit(1);
  }
  throw err;
}

if (!fs.existsSync(uploadDir)) {
  process.stdout.write(`Dossier d'uploads introuvable (${uploadDir}) : rien à faire.\n`);
  process.exit(0);
}

let processed = 0;
let skipped = 0;
let failed = 0;

for (const name of (await fs.promises.readdir(uploadDir)).sort()) {
  const uuid = originalUuid(name);
  if (!uuid) continue;
  const complete = VARIANT_WIDTHS.every((w) => fs.existsSync(path.join(uploadDir, variantFilename(uuid, w))));
  if (complete) {
    skipped++;
    continue;
  }
  try {
    await writeVariants(path.join(uploadDir, name), uploadDir, uuid);
    processed++;
  } catch (err) {
    failed++;
    await removeVariants(uploadDir, uuid);
    process.stderr.write(`Échec pour ${name} : ${(err as Error).message}\n`);
  }
}

process.stdout.write(`Variantes d'images : ${processed} traitée(s), ${skipped} déjà à jour, ${failed} en erreur.\n`);
process.exit(failed > 0 ? 1 : 0);

import path from "node:path";
import { fileURLToPath } from "node:url";

/** Dossier `server/` (identique depuis `src/utils` et `dist/utils`). */
export const SERVER_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

/** Racine du monorepo (où se trouve `.env`). */
export const PROJECT_ROOT = path.resolve(SERVER_ROOT, "..");

/** Résout un chemin relatif au dossier `server/` (":memory:" inchangé). */
export function resolveFromServer(p: string): string {
  if (p === ":memory:") return p;
  return path.isAbsolute(p) ? p : path.resolve(SERVER_ROOT, p);
}

/**
 * Vite dédié aux e2e : port 5181 (jamais 5173), proxy vers l'API e2e (E2E_API_PORT, défaut 3101).
 * Reprend client/vite.config.ts tel quel pour le reste.
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { UserConfig } from "vite";
import clientConfig from "../../client/vite.config";

const clientDir = fileURLToPath(new URL("../../client", import.meta.url));
const apiTarget = `http://localhost:${process.env.E2E_API_PORT ?? "3101"}`;
const proxy = {
  "/api": { target: apiTarget, changeOrigin: true },
  "/uploads": { target: apiTarget, changeOrigin: true },
};

const base = clientConfig as UserConfig;
// Composition manuelle : mergeConfig altère les plugins (vite-react-refresh-wrapper : « Missing field moduleType »).
export default {
  ...base,
  root: clientDir,
  envDir: path.join(clientDir, ".."),
  // hmr/watch désactivés : les modifications en direct de client/src par l'équipe ne doivent pas recharger la page en plein test.
  server: { ...base.server, port: Number(process.env.E2E_WEB_PORT ?? 5181), strictPort: true, proxy, hmr: false, watch: null },
  // Build de prévisualisation pour Lighthouse (tests/perf/lighthouse.ts) : port 4181, même proxy vers l'API e2e.
  preview: { port: Number(process.env.E2E_PREVIEW_PORT ?? 4181), strictPort: true, proxy },
  cacheDir: path.join(clientDir, "..", "node_modules", ".vite-e2e"),
} satisfies UserConfig;

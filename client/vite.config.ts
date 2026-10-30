import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, URL } from "node:url";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

const apiTarget = "http://localhost:3001";

type OutputChunk = {
  type: "chunk";
  fileName: string;
  imports: string[];
  facadeModuleId: string | null;
  isEntry: boolean;
  viteMetadata?: { importedCss: Set<string> };
};
type BundleItem = OutputChunk | { type: "asset"; fileName: string };
type Files = { js: string[]; css: string[] };

/** Même aiguillage que src/mobile/useDeviceClass.ts (phone ou tablet → accueil mobile). */
const MOBILE_MEDIA = "(max-width: 743px), (pointer: coarse)";
const DESKTOP_MEDIA = "(min-width: 744px) and (pointer: fine)";

/**
 * Préchargements de démarrage (LCP) :
 * - interface de l'appareil (accueil mobile ou bureau) : `modulepreload` + CSS en dur dans le HTML, choisis par
 *   `media`, donc demandés en parallèle du JS principal au lieu d'après lui ;
 * - lien profond (#/projets…) : la table JSON #boot-hints, lue par public/hints.js (script asynchrone : la CSP
 *   interdit le JS en ligne), précharge le chunk de l'app et sa donnée d'API.
 * La police n'est plus préchargée : elle concurrençait ces requêtes (font-display: swap, aucun décalage).
 */
function bootHints(): Plugin {
  const srcDir = fileURLToPath(new URL("./src", import.meta.url));
  return {
    name: "boot-hints",
    apply: "build",
    transformIndexHtml: {
      order: "post",
      handler(html, ctx) {
        const bundle = (ctx.bundle ?? {}) as unknown as Record<string, BundleItem>;
        const chunks = Object.values(bundle).filter((item): item is OutputChunk => item.type === "chunk");
        const byFile = new Map(chunks.map((chunk) => [chunk.fileName, chunk]));
        const entry = chunks.find((chunk) => chunk.isEntry);
        if (!entry) return html;
        const loaded = new Set([entry.fileName, ...entry.imports]);
        const closure = (chunk: OutputChunk | undefined): Files => {
          const js = new Set<string>();
          const css = new Set<string>();
          const visit = (file: string) => {
            if (loaded.has(file) || js.has(file)) return;
            js.add(file);
            const current = byFile.get(file);
            current?.viteMetadata?.importedCss.forEach((sheet) => css.add(sheet));
            current?.imports.forEach(visit);
          };
          if (chunk) visit(chunk.fileName);
          return { js: [...js].map((file) => `/${file}`), css: [...css].map((file) => `/${file}`) };
        };
        const chunkOf = (source: string) => chunks.find((chunk) => chunk.facadeModuleId === path.join(srcDir, source));

        const registry = readFileSync(path.join(srcDir, "apps", "registry.ts"), "utf8");
        const apiConstants = new Map(
          [
            ...readFileSync(path.join(srcDir, "api", "projects.ts"), "utf8").matchAll(
              /export const (\w+) = "([^"]+)"/g,
            ),
          ].map((match) => [match[1], match[2]] as const),
        );
        const apps: Record<string, Files & { api?: string }> = {};
        for (const block of registry.split(/\n {2}\{\n/).slice(1)) {
          const source = /lazyApp\(\(\) => import\("\.\/([^"]+)"\)\)/.exec(block)?.[1];
          const slug = /hashSlug: "([^"]+)"/.exec(block)?.[1];
          if (!source || !slug) continue;
          const api = apiConstants.get(/prefetch: (\w+)/.exec(block)?.[1] ?? "");
          apps[slug] = { ...closure(chunkOf(`apps/${source}.tsx`)), ...(api ? { api } : {}) };
        }
        const json = JSON.stringify({ apps }).replace(/</g, "\\u003c");
        const preload = ({ js, css }: Files, media: string) => [
          ...js.map((href) => ({
            tag: "link",
            attrs: { rel: "modulepreload", crossorigin: "", href, media },
            injectTo: "head" as const,
          })),
          ...css.map((href) => ({
            tag: "link",
            attrs: { rel: "preload", as: "style", crossorigin: "", href, media },
            injectTo: "head" as const,
          })),
        ];
        return {
          html,
          tags: [
            ...preload(closure(chunkOf("mobile/MobileHome.tsx")), MOBILE_MEDIA),
            ...preload(closure(chunkOf("os/Desktop.tsx")), DESKTOP_MEDIA),
            { tag: "script", attrs: { type: "application/json", id: "boot-hints" }, children: json, injectTo: "head" },
            { tag: "script", attrs: { src: "/hints.js", async: true }, injectTo: "head" },
          ],
        };
      },
    },
  };
}

/**
 * Lecteur de replay isolé (API v1.10 §6 duodecies, R-23) : rrweb-player (UMD, version figée) + replay/host.js, servis
 * en un seul fichier à chemin exact (`REPLAY_PLAYER_PATH`), seul script autorisé par la CSP du `srcdoc` du lecteur.
 */
const REPLAY_PLAYER_PATH = "/replay/player-2.1.7.js";
function replayPlayer(): Plugin {
  const source = () => {
    const umd = readFileSync(
      fileURLToPath(new URL("../node_modules/rrweb-player/dist/rrweb-player.umd.min.cjs", import.meta.url)),
      "utf8",
    );
    const host = readFileSync(fileURLToPath(new URL("./replay/host.js", import.meta.url)), "utf8");
    return `${umd.replace(/\/\/# sourceMappingURL=.*$/m, "")};\n${host}`;
  };
  return {
    name: "replay-player",
    configureServer(server) {
      server.middlewares.use(REPLAY_PLAYER_PATH, (_req, res) => {
        res.setHeader("Content-Type", "text/javascript; charset=utf-8");
        res.end(source());
      });
    },
    configurePreviewServer(server) {
      server.middlewares.use(REPLAY_PLAYER_PATH, (_req, res) => {
        res.setHeader("Content-Type", "text/javascript; charset=utf-8");
        res.end(source());
      });
    },
    generateBundle() {
      this.emitFile({ type: "asset", fileName: REPLAY_PLAYER_PATH.slice(1), source: source() });
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), bootHints(), replayPlayer()],
  // Un seul .env, à la racine du monorepo (seules les variables VITE_* sont exposées).
  envDir: "..",
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  server: {
    port: 5173,
    strictPort: true,
    proxy: {
      "/api": { target: apiTarget, changeOrigin: true },
      "/uploads": { target: apiTarget, changeOrigin: true },
    },
  },
  preview: {
    port: 4173,
    proxy: {
      "/api": { target: apiTarget, changeOrigin: true },
      "/uploads": { target: apiTarget, changeOrigin: true },
    },
  },
  build: {
    target: "es2022",
    chunkSizeWarningLimit: 1200,
  },
});

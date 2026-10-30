/**
 * Q50 — budgets de build v1.12 (PLAN §1 decies) sur un `vite build` dans un dossier temporaire (aucun serveur, aucun port) :
 * - JS initial du bureau (scripts de index.html + modulepreload, gzip) ≤ 180 Ko ;
 * - CSS initial (feuilles liées par index.html, gzip) ≤ 40 Ko ;
 * - aucun chunk lazy > 350 Ko gzip, hors three / maplibre ;
 * - aucun chunk three / maplibre dans le chargement initial.
 * Usage : npx tsx tests/perf/budgets.ts   (BUDGET_JS_KB, BUDGET_CSS_KB, BUDGET_LAZY_KB pour surcharger)
 */
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

const root = fileURLToPath(new URL("../..", import.meta.url));
const tmp = mkdtempSync(path.join(tmpdir(), "portfolio-budget-"));
const out = path.join(tmp, "dist");
const KB = 1024;
const JS_MAX = Number(process.env.BUDGET_JS_KB ?? 180) * KB;
const CSS_MAX = Number(process.env.BUDGET_CSS_KB ?? 40) * KB;
const LAZY_MAX = Number(process.env.BUDGET_LAZY_KB ?? 350) * KB;
const HEAVY = /three|maplibre/i;

const build = () =>
  new Promise<void>((resolve, reject) => {
    const c = spawn("node_modules/.bin/vite", ["build", "--config", "tests/e2e/vite.e2e.config.ts", "--outDir", out, "--emptyOutDir"], {
      cwd: root,
      env: { ...process.env, E2E_API_PORT: "3101", VITE_API_URL: "" },
      stdio: ["ignore", "ignore", "inherit"],
    });
    c.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`vite build → ${code}`))));
  });
const gz = (file: string) => gzipSync(readFileSync(file), { level: 9 }).length;
const walk = (dir: string): string[] => readdirSync(dir).flatMap((f) => (statSync(path.join(dir, f)).isDirectory() ? walk(path.join(dir, f)) : [path.join(dir, f)]));
const kb = (n: number) => `${(n / KB).toFixed(1)} Ko`;

let exitCode = 0;
const fail = (msg: string) => {
  console.error(`ÉCHEC ${msg}`);
  exitCode = 1;
};
try {
  await build();
  const html = readFileSync(path.join(out, "index.html"), "utf8");
  const attr = (re: RegExp) => [...html.matchAll(re)].map((m) => m[1]!).filter((u) => !/^https?:/.test(u));
  const initialJs = [...new Set([...attr(/<script[^>]+type="module"[^>]+src="([^"]+)"/g), ...attr(/<link[^>]+rel="modulepreload"[^>]+href="([^"]+)"/g)])];
  const initialCss = [...new Set(attr(/<link[^>]+rel="stylesheet"[^>]+href="([^"]+)"/g))];
  const abs = (u: string) => path.join(out, u.replace(/^\//, ""));
  const jsSize = initialJs.reduce((s, u) => s + gz(abs(u)), 0);
  const cssSize = initialCss.reduce((s, u) => s + gz(abs(u)), 0);
  const report: Record<string, unknown> = { initialJs: { files: initialJs, gzip: kb(jsSize), max: kb(JS_MAX) }, initialCss: { files: initialCss, gzip: kb(cssSize), max: kb(CSS_MAX) } };
  if (jsSize > JS_MAX) fail(`JS initial ${kb(jsSize)} > ${kb(JS_MAX)}`);
  if (cssSize > CSS_MAX) fail(`CSS initial ${kb(cssSize)} > ${kb(CSS_MAX)}`);
  for (const u of initialJs) if (HEAVY.test(path.basename(u))) fail(`chunk lourd dans le chargement initial : ${u}`);
  const initialSet = new Set(initialJs.map(abs));
  const lazy = walk(out).filter((f) => f.endsWith(".js") && !initialSet.has(f)).map((f) => ({ file: path.relative(out, f), gzip: gz(f) })).sort((a, b) => b.gzip - a.gzip);
  report.biggestLazy = lazy.slice(0, 8).map((c) => `${c.file} ${kb(c.gzip)}`);
  for (const c of lazy) if (!HEAVY.test(c.file) && c.gzip > LAZY_MAX) fail(`chunk lazy ${c.file} ${kb(c.gzip)} > ${kb(LAZY_MAX)}`);
  console.log(JSON.stringify(report, null, 2));
} catch (err) {
  console.error(err);
  exitCode = 2;
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
process.exit(exitCode);

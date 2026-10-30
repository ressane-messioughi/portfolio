/**
 * Mesure Lighthouse mobile (Performance + Accessibilité) sur un build de prévisualisation isolé :
 * API e2e sur 3101 (base + uploads temporaires), `vite build` dans un dossier temporaire, `vite preview` sur 4181,
 * Chromium de Playwright. Tout est arrêté à la fin. Jamais 5173 / 5180 / 3001.
 * Usage : npx tsx tests/perf/lighthouse.ts   (seuils : LH_MIN_PERF, LH_MIN_A11Y, LH_MAX_LCP_MS, LH_MAX_CLS ; défauts v1.12 0.9 / 0.95 / 2500 / 0.05)
 */
import { spawn, type ChildProcess } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";
import * as chromeLauncher from "chrome-launcher";
import lighthouse from "lighthouse";

const root = fileURLToPath(new URL("../..", import.meta.url));
const API_PORT = "3101";
const PREVIEW_PORT = "4181";
const tmp = mkdtempSync(path.join(tmpdir(), "portfolio-lh-"));
const outDir = path.join(tmp, "dist");
const children: ChildProcess[] = [];

function start(cmd: string, args: string[], env: Record<string, string>) {
  const child = spawn(cmd, args, { cwd: root, env: { ...process.env, ...env }, stdio: ["ignore", "ignore", "pipe"], detached: true });
  child.stderr?.on("data", (d) => process.env.LH_DEBUG && process.stderr.write(d));
  children.push(child);
  return child;
}
function run(cmd: string, args: string[], env: Record<string, string>) {
  return new Promise<void>((resolve, reject) => {
    const c = spawn(cmd, args, { cwd: root, env: { ...process.env, ...env }, stdio: ["ignore", "ignore", "inherit"] });
    c.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`${cmd} ${args.join(" ")} → ${code}`))));
  });
}
async function waitFor(url: string, ms = 90_000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try {
      if ((await fetch(url)).ok) return;
    } catch {
      /* pas encore prêt */
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`timeout ${url}`);
}

// v1.12 (PLAN §1 decies, Q50) : Lighthouse mobile ≥ 0.90 sur chaque page, LCP ≤ 2.5 s, CLS < 0.05 (LH_MIN_PERF force un seuil unique).
const minPerfByPage: Record<string, number> = { accueil: 0.9, projets: 0.9 };
const minPerfFor = (label: string) => Number(process.env.LH_MIN_PERF ?? minPerfByPage[label] ?? 0.9);
const MAX_LCP_MS = Number(process.env.LH_MAX_LCP_MS ?? 2500);
const MAX_CLS = Number(process.env.LH_MAX_CLS ?? 0.05);
const minA11y = Number(process.env.LH_MIN_A11Y ?? 0.95);
let chrome: chromeLauncher.LaunchedChrome | undefined;
let exitCode = 0;
try {
  start("node_modules/.bin/tsx", ["tests/e2e/api-server.ts"], {
    NODE_ENV: "development",
    PORT: API_PORT,
    CORS_ORIGIN: `http://localhost:${PREVIEW_PORT}`,
    DATABASE_PATH: path.join(tmp, "lh.db"),
    UPLOAD_DIR: path.join(tmp, "uploads"),
    JWT_SECRET: "lh-secret-lh-secret-lh-secret-0123456789",
    ADMIN_EMAIL: "admin-lh@example.com",
    ADMIN_PASSWORD: "mot-de-passe-lh",
    ADMIN_PASSWORD_HASH: "",
    MAIL_ENABLED: "false",
    SMTP_HOST: "",
    MAIL_TO: "",
    GITHUB_USERNAME: "",
    GITHUB_TOKEN: "",
  });
  await waitFor(`http://localhost:${API_PORT}/api/health`);
  const viteEnv = { E2E_API_PORT: API_PORT, E2E_PREVIEW_PORT: PREVIEW_PORT, VITE_API_URL: "" };
  await run("node_modules/.bin/vite", ["build", "--config", "tests/e2e/vite.e2e.config.ts", "--outDir", outDir, "--emptyOutDir"], viteEnv);
  start("node_modules/.bin/vite", ["preview", "--config", "tests/e2e/vite.e2e.config.ts", "--outDir", outDir], viteEnv);
  const url = `http://localhost:${PREVIEW_PORT}/`;
  await waitFor(url);

  chrome = await chromeLauncher.launch({ chromePath: chromium.executablePath(), chromeFlags: ["--headless=new", "--no-sandbox"] });
  const results: Record<string, { performance: number; accessibility: number; failedA11y: string[]; metrics: Record<string, string>; lcpMs: number; cls: number }> = {};
  for (const [label, hash] of [["accueil", ""], ["projets", "#/projets"]] as const) {
    const r = await lighthouse(url + hash, { port: chrome.port, output: "json", logLevel: "error", onlyCategories: ["performance", "accessibility"], formFactor: "mobile", screenEmulation: { mobile: true, width: 390, height: 844, deviceScaleFactor: 3, disabled: false } });
    const lhr = r!.lhr;
    const audits = lhr.audits;
    results[label] = {
      performance: lhr.categories.performance.score ?? 0,
      accessibility: lhr.categories.accessibility.score ?? 0,
      failedA11y: lhr.categories.accessibility.auditRefs.filter((a) => audits[a.id].score !== null && audits[a.id].score! < 1 && a.weight > 0).map((a) => a.id),
      metrics: Object.fromEntries(["first-contentful-paint", "largest-contentful-paint", "total-blocking-time", "cumulative-layout-shift", "speed-index"].map((k) => [k, audits[k]?.displayValue ?? "?"])),
      lcpMs: audits["largest-contentful-paint"]?.numericValue ?? Number.POSITIVE_INFINITY,
      cls: audits["cumulative-layout-shift"]?.numericValue ?? Number.POSITIVE_INFINITY,
    };
    writeFileSync(path.join(root, "test-results", `lighthouse-${label}.json`), JSON.stringify(lhr));
  }
  console.log(JSON.stringify(results, null, 2));
  for (const [label, r] of Object.entries(results)) {
    if (r.performance < minPerfFor(label)) (console.error(`ÉCHEC ${label} : Performance ${r.performance} < ${minPerfFor(label)}`), (exitCode = 1));
    if (r.accessibility < minA11y) (console.error(`ÉCHEC ${label} : Accessibilité ${r.accessibility} < ${minA11y}`), (exitCode = 1));
    if (!(r.lcpMs <= MAX_LCP_MS)) (console.error(`ÉCHEC ${label} : LCP ${Math.round(r.lcpMs)} ms > ${MAX_LCP_MS} ms`), (exitCode = 1));
    if (!(r.cls < MAX_CLS)) (console.error(`ÉCHEC ${label} : CLS ${r.cls} ≥ ${MAX_CLS}`), (exitCode = 1));
  }
} catch (err) {
  console.error(err);
  exitCode = 2;
} finally {
  await chrome?.kill();
  for (const c of children) {
    try {
      if (c.pid) process.kill(-c.pid, "SIGTERM"); // groupe de processus complet (aucun serveur orphelin)
    } catch {
      /* déjà arrêté */
    }
  }
  await new Promise((r) => setTimeout(r, 500));
  rmSync(tmp, { recursive: true, force: true });
}
process.exit(exitCode);

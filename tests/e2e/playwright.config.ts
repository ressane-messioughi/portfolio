import { defineConfig, devices } from "@playwright/test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = fileURLToPath(new URL("../..", import.meta.url));

/**
 * E2E isolés : n'utilise NI le port 5173 NI le 3001, NI la base réelle.
 * - API : `tsx tests/e2e/api-server.ts` (= server/src/index.ts, limites de débit relâchées) sur E2E_API_PORT (3101), base + uploads dans un dossier temporaire,
 *   SMTP désactivé (delivered:false), identifiants admin de test.
 * - Client : Vite sur E2E_WEB_PORT (5181) via tests/e2e/vite.e2e.config.ts (proxy → API e2e).
 * Le dossier temporaire est créé une fois (process principal, hérité par les workers) et supprimé en teardown.
 */
import { E2E_ADMIN } from "./helpers";
const apiPort = process.env.E2E_API_PORT ?? "3101";
const webPort = process.env.E2E_WEB_PORT ?? "5181";
process.env.E2E_API_PORT = apiPort;
process.env.E2E_WEB_PORT = webPort;
process.env.E2E_TMP ??= mkdtempSync(path.join(tmpdir(), "portfolio-e2e-"));
const tmp = process.env.E2E_TMP;

export default defineConfig({
  testDir: ".",
  testMatch: "**/*.spec.ts",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 45_000,
  expect: { timeout: 10_000 },
  reporter: [["list"]],
  outputDir: path.join(rootDir, "test-results/e2e"),
  globalTeardown: "./global-teardown.ts",
  use: {
    baseURL: `http://localhost:${webPort}`,
    trace: "retain-on-failure",
    // Démarrage déjà vu (v1.8) et notification d'information v1.10 déjà lue (noticeVersion 1), sinon elles recouvrent tout.
    // Les tests du boot et de la notification repartent d'un stockage vide (test.use({ storageState: EMPTY_STATE })).
    storageState: {
      cookies: [],
      origins: [{ origin: `http://localhost:${webPort}`, localStorage: [{ name: "boot_seen", value: "1" }, { name: "privacy_notice_seen", value: "1" }] }],
    },
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "desktop",
      testIgnore: ["**/mobile.spec.ts", "**/*.mobile.spec.ts", "**/*.responsive.spec.ts"],
      // Micro factice (mémo vocal) : n'agit que si une page appelle getUserMedia.
      use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 }, launchOptions: { args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] } },
    },
    {
      name: "mobile",
      testMatch: ["**/mobile.spec.ts", "**/*.mobile.spec.ts"],
      use: { ...devices["Pixel 7"] },
    },
    // Q48 (v1.12) : iPhone aussi sous WebKit (moteur réel d'iOS).
    {
      name: "mobile-webkit",
      testMatch: ["**/ios.mobile.spec.ts"],
      use: { ...devices["iPhone 15"] },
    },
    // Q50 (v1.12) : suite bureau aussi sur Firefox et WebKit (E2E_ENGINES=1 ; navigateurs déjà installés : firefox-1538, webkit-2370).
    ...(process.env.E2E_ENGINES
      ? (
          [
            ["desktop-firefox", devices["Desktop Firefox"]],
            ["desktop-webkit", devices["Desktop Safari"]],
          ] as const
        ).map(([name, use]) => ({
          name,
          testIgnore: ["**/mobile.spec.ts", "**/*.mobile.spec.ts", "**/*.responsive.spec.ts"],
          use: {
            ...use,
            viewport: { width: 1440, height: 900 },
            ...(name === "desktop-firefox" ? { launchOptions: { firefoxUserPrefs: { "media.navigator.streams.fake": true, "media.navigator.permission.disabled": true } } } : {}),
            // WebKit : périphériques de capture factices intégrés, il suffit d'accorder la permission.
            ...(name === "desktop-webkit" ? { permissions: ["microphone"] } : {}),
          },
        }))
      : []),
    // Responsive iOS / iPadOS (WebKit, comme sur l'appareil) : uniquement *.responsive.spec.ts.
    ...(
      [
        ["iphone-se-320", { ...devices["iPhone SE"], viewport: { width: 320, height: 568 } }],
        ["iphone-15", devices["iPhone 15"]],
        ["iphone-15-pro-max", devices["iPhone 15 Pro Max"]],
        ["ipad-mini", devices["iPad Mini"]],
        ["ipad-pro-portrait", devices["iPad Pro 11"]],
        ["ipad-pro-landscape", devices["iPad Pro 11 landscape"]],
      ] as const
    // WebKit de cette version de Playwright non installé (webkit-2370) : moteur Chromium avec le profil iOS (viewport,
    // DPR, toucher, UA). Mettre E2E_IOS_WEBKIT=1 une fois `npx playwright install webkit` fait par le team-lead.
    ).map(([name, use]) => ({
      name,
      testMatch: ["**/*.responsive.spec.ts"],
      use: { ...use, ...(process.env.E2E_IOS_WEBKIT ? {} : { browserName: "chromium" as const, defaultBrowserType: undefined }) },
    })),
  ],
  webServer: [
    {
      command: "npx tsx tests/e2e/api-server.ts", // = server/src/index.ts avec limites de débit relâchées
      cwd: rootDir,
      url: `http://localhost:${apiPort}/api/health`,
      reuseExistingServer: false,
      timeout: 60_000,
      stdout: "ignore",
      stderr: "pipe",
      env: {
        NODE_ENV: "development",
        PORT: apiPort,
        CORS_ORIGIN: `http://localhost:${webPort}`,
        DATABASE_PATH: path.join(tmp, "e2e.db"),
        UPLOAD_DIR: path.join(tmp, "uploads"),
        JWT_SECRET: "e2e-secret-e2e-secret-e2e-secret-0123456789",
        ADMIN_EMAIL: E2E_ADMIN.email,
        ADMIN_PASSWORD: E2E_ADMIN.password,
        ADMIN_PASSWORD_HASH: "",
        MAIL_ENABLED: "false",
        SMTP_HOST: "",
        MAIL_TO: "",
        // v1.7 : jamais d'appel réel à api.github.com en e2e (les tests mockent /api/github/profile).
        GITHUB_USERNAME: "",
        GITHUB_TOKEN: "",
      },
    },
    {
      // Vite 8 unique, hissé à la racine (devDependency racine).
      command: "node_modules/.bin/vite --config tests/e2e/vite.e2e.config.ts",
      cwd: rootDir,
      url: `http://localhost:${webPort}`,
      reuseExistingServer: false,
      timeout: 120_000,
      stdout: "ignore",
      stderr: "pipe",
      env: { E2E_API_PORT: apiPort, E2E_WEB_PORT: webPort, VITE_API_URL: "" },
    },
  ],
});

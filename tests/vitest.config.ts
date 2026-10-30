import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const rootDir = fileURLToPath(new URL("..", import.meta.url));
const clientSrc = fileURLToPath(new URL("../client/src", import.meta.url));

export default defineConfig({
  root: rootDir,
  test: {
    projects: [
      {
        extends: false,
        root: rootDir,
        test: {
          name: "api",
          environment: "node",
          include: ["tests/api/**/*.test.ts"],
          // better-sqlite3 (module natif) : des forks isolés sont plus sûrs que les threads.
          pool: "forks",
          env: { NODE_ENV: "test" },
          testTimeout: 15_000,
        },
      },
      {
        extends: false,
        root: rootDir,
        resolve: { alias: { "@": clientSrc } },
        oxc: { jsx: { runtime: "automatic" } },
        test: {
          name: "client",
          environment: "jsdom",
          include: ["tests/client/**/*.test.{ts,tsx}"],
          setupFiles: ["tests/client/setup.ts"],
          env: { VITE_API_URL: "" },
          css: false,
        },
      },
      {
        extends: false,
        root: rootDir,
        test: {
          name: "static",
          environment: "node",
          include: ["tests/static/**/*.test.ts"],
        },
      },
    ],
  },
});

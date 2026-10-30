import { rmSync } from "node:fs";

/** Supprime la base et les uploads temporaires des e2e (conservées si E2E_KEEP=1 ; les traces d échec vont dans test-results/e2e). */
export default function globalTeardown(): void {
  const dir = process.env.E2E_TMP;
  if (dir && dir.includes("portfolio-e2e-") && !process.env.E2E_KEEP) rmSync(dir, { recursive: true, force: true });
}

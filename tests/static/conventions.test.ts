import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = fileURLToPath(new URL("../..", import.meta.url));
const clientSrc = path.join(root, "client/src");
const serverSrc = path.join(root, "server/src");

function walk(dir: string, exts = /\.(ts|tsx|js|jsx|mjs|cjs)$/): string[] {
  if (!existsSync(dir)) return [];
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    if (entry === "node_modules" || entry === "dist") continue;
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...walk(full, exts));
    else if (exts.test(entry)) out.push(full);
  }
  return out;
}

/** Retire commentaires et littéraux de chaîne simples pour limiter les faux positifs. */
function stripComments(src: string): string {
  return src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
}

function offenders(files: string[], re: RegExp): string[] {
  const hits: string[] = [];
  for (const f of files) {
    const lines = stripComments(readFileSync(f, "utf8")).split("\n");
    lines.forEach((line, i) => {
      if (re.test(line)) hits.push(`${path.relative(root, f)}:${i + 1}: ${line.trim()}`);
    });
  }
  return hits;
}

const clientFiles = walk(clientSrc);
const serverFiles = walk(serverSrc);
const allFiles = [...clientFiles, ...serverFiles];

describe("Conventions (PLAN §3, §7.2)", () => {
  it("les sources existent", () => {
    expect(clientFiles.length, "client/src vide").toBeGreaterThan(0);
    expect(serverFiles.length, "server/src vide").toBeGreaterThan(0);
  });

  it("aucun fetch( hors client/src/lib/api.ts", () => {
    const apiTs = path.join(clientSrc, "lib/api.ts");
    const hits = offenders(
      clientFiles.filter((f) => f !== apiTs),
      /(^|[^.\w])fetch\s*\(|window\.fetch|globalThis\.fetch/,
    );
    expect(hits).toEqual([]);
  });

  it("aucun axios / react-query", () => {
    expect(offenders(allFiles, /from\s+["'](axios|@tanstack\/react-query|react-query)["']/)).toEqual([]);
  });

  it("aucune chaîne .then( / .catch( (async/await partout)", () => {
    expect(offenders(allFiles, /\.then\s*\(|\)\s*\.catch\s*\(/)).toEqual([]);
  });

  it("aucun require( ni module.exports", () => {
    expect(offenders(allFiles, /(^|[^.\w])require\s*\(|module\.exports/)).toEqual([]);
  });

  it("process.env lu uniquement dans server/src/config/env.ts et server/src/index.ts", () => {
    const allowed = new Set([path.join(serverSrc, "config/env.ts"), path.join(serverSrc, "index.ts")]);
    const hits = offenders(serverFiles.filter((f) => !allowed.has(f)), /process\.env/);
    expect(hits).toEqual([]);
  });

  it("pas de process.env côté client (import.meta.env.VITE_* uniquement)", () => {
    expect(offenders(clientFiles, /process\.env/)).toEqual([]);
    expect(offenders(clientFiles, /import\.meta\.env\.(?!VITE_|DEV\b|PROD\b|MODE\b|BASE_URL\b|SSR\b)\w+/)).toEqual([]);
  });

  it("aucun secret en dur", () => {
    const secretRe =
      /(JWT_SECRET|ADMIN_PASSWORD|SMTP_PASS)\s*[:=]\s*["'`][^"'`]{4,}|\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}|-----BEGIN [A-Z ]*PRIVATE KEY-----|(secret|password|passwd)\s*[:=]\s*["'`][^"'`\s]{8,}["'`]/i;
    expect(offenders(allFiles, secretRe)).toEqual([]);
  });

  it("pas de console.log côté serveur (pino)", () => {
    const hits = offenders(
      serverFiles.filter((f) => !f.includes(`${path.sep}scripts${path.sep}`)),
      /console\.log\s*\(/,
    );
    expect(hits).toEqual([]);
  });

  it("imports relatifs serveur avec extension .js (NodeNext)", () => {
    const hits = offenders(serverFiles, /from\s+["']\.{1,2}\/[^"']*(?<!\.js|\.json)["']/);
    expect(hits).toEqual([]);
  });

  it("pas de valeurs d'animation en dur hors client/src/animations (transition={{ duration…)", () => {
    const anim = path.join(clientSrc, "animations");
    const hits = offenders(
      clientFiles.filter((f) => !f.startsWith(anim)),
      /transition=\{\{[^}]*(duration|stiffness|damping)|animate=\{\{/,
    );
    expect(hits).toEqual([]);
  });

  it("le rendu Markdown est assaini (rehype-sanitize) et pas de dangerouslySetInnerHTML", () => {
    const md = offenders(clientFiles, /<ReactMarkdown|from\s+["']react-markdown["']/);
    if (md.length > 0) expect(offenders(clientFiles, /rehype-sanitize|rehypeSanitize/).length).toBeGreaterThan(0);
    expect(offenders(clientFiles, /dangerouslySetInnerHTML/)).toEqual([]);
  });
});

describe("Sécurité statique", () => {
  it("le serveur valide l'env avec zod", () => {
    const envTs = path.join(serverSrc, "config/env.ts");
    expect(existsSync(envTs)).toBe(true);
    expect(readFileSync(envTs, "utf8")).toMatch(/from\s+["']zod["']/);
  });

  it("jwt.verify restreint l'algorithme (HS256)", () => {
    const hits = offenders(serverFiles, /\.verify\s*\(/);
    const files = [...new Set(hits.map((h) => h.split(":")[0]))];
    for (const f of files) {
      if (!/jwt|auth/i.test(f)) continue;
      expect(readFileSync(path.join(root, f), "utf8"), f).toMatch(/algorithms\s*:\s*\[\s*["']HS256["']\s*\]/);
    }
  });

  it("aucun .env commité dans client/ ou server/", () => {
    expect(existsSync(path.join(root, "client/.env"))).toBe(false);
    expect(existsSync(path.join(root, "server/.env"))).toBe(false);
  });
});

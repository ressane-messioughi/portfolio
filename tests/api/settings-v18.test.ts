import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { bearer, buildApp, detailPaths, expectApiError, login } from "./helpers.js";

/** API v1.8 §6 bis — réglage `boot` (démarrage MS-DOS) ; CSP YouTube (Q23). */

/** Lignes par défaut lues dans CONTENT.md §10 (« couleur · délai · texte », (H) = hidden). */
function contentBootLines() {
  const md = readFileSync(fileURLToPath(new URL("../../docs/CONTENT.md", import.meta.url)), "utf8");
  const sec = md.slice(md.indexOf("## 10."));
  const block = sec.slice(sec.indexOf("```") + 3, sec.indexOf("```", sec.indexOf("```") + 3)).replace(/^\n/, "");
  return block
    .split("\n")
    .filter((l) => l.includes("·"))
    .map((l) => {
      const [color, delay, ...rest] = l.split("·");
      let text = rest.join("·").replace(/^ /, "");
      const hidden = /\(H\)\s*$/.test(text);
      if (hidden) text = text.replace(/\s*\(H\)\s*$/, "");
      return { color: color.trim(), delayMs: Number(delay.trim()), hidden, text };
    });
}
const CONTENT_LINES = contentBootLines();

let ctx: ReturnType<typeof buildApp>;
let auth: { Authorization: string };
afterEach(() => ctx?.cleanup());
beforeEach(async () => {
  ctx = buildApp();
  auth = bearer(await login(ctx.app));
});
const get = async () => (await request(ctx.app).get("/api/settings")).body;
const patch = (body: unknown, withAuth = true) => {
  const r = request(ctx.app).patch("/api/settings");
  return (withAuth ? r.set(auth) : r).send(body as object);
};
const line = (text: string, extra: Record<string, unknown> = {}) => ({ text, ...extra });

describe("GET — boot par défaut (CONTENT §10)", () => {
  it("enabled, welcomeText, showAvatar, speed, hiddenChance par défaut ; ~40 lignes conformes à CONTENT §10", async () => {
    const { boot } = await get();
    expect(boot).toMatchObject({ enabled: true, welcomeText: "Bienvenue", showAvatar: true, speed: 1, hiddenChance: 10 });
    expect(CONTENT_LINES.length).toBeGreaterThanOrEqual(35);
    expect(boot.lines).toHaveLength(CONTENT_LINES.length);
    boot.lines.forEach((l: Record<string, unknown>, i: number) => {
      expect(Object.keys(l).sort()).toEqual(["color", "delayMs", "hidden", "text"]);
      expect(l.color, `ligne ${i}`).toBe(CONTENT_LINES[i].color);
      expect(l.delayMs, `ligne ${i}`).toBe(CONTENT_LINES[i].delayMs);
      expect(l.hidden, `ligne ${i}`).toBe(CONTENT_LINES[i].hidden);
      expect(String(l.text).trimEnd(), `ligne ${i}`).toBe(CONTENT_LINES[i].text.trimEnd());
    });
    expect(boot.lines.filter((l: { hidden: boolean }) => l.hidden)).toHaveLength(CONTENT_LINES.filter((l) => l.hidden).length);
    // Espaces de tête conservés (lignes NON trimées).
    expect(boot.lines.some((l: { text: string }) => l.text.startsWith("  Maître primaire"))).toBe(true);
    expect(JSON.stringify(boot)).not.toMatch(/Microsoft|MS-DOS/);
  });
});

describe("PATCH boot", () => {
  it("fusion par champ ; lines REMPLACÉ entièrement ; défauts de ligne (color default, delayMs 60, hidden false) ; texte non trimé", async () => {
    const a = await patch({ boot: { welcomeText: "Salut", speed: 2 } });
    expect(a.status, JSON.stringify(a.body)).toBe(200);
    expect(a.body.boot).toMatchObject({ enabled: true, welcomeText: "Salut", speed: 2, hiddenChance: 10 });
    expect(a.body.boot.lines).toHaveLength(CONTENT_LINES.length);

    const b = await patch({ boot: { lines: [line("  indenté  "), line("Erreur", { color: "red", delayMs: 0, hidden: true }), line("")] } });
    expect(b.status, JSON.stringify(b.body)).toBe(200);
    expect(b.body.boot.lines).toEqual([
      { text: "  indenté  ", color: "default", delayMs: 60, hidden: false },
      { text: "Erreur", color: "red", delayMs: 0, hidden: true },
      { text: "", color: "default", delayMs: 60, hidden: false },
    ]);
    expect(b.body.boot.welcomeText).toBe("Salut");
    expect((await patch({ boot: { lines: [] } })).body.boot.lines).toEqual([]);
  });

  it("bornes acceptées : speed 0.25 et 4, hiddenChance 2 et 100, welcomeText 80, text 200, delayMs 2000, 500 lignes", async () => {
    const res = await patch({
      boot: { speed: 0.25, hiddenChance: 2, welcomeText: "w".repeat(80), lines: Array.from({ length: 500 }, () => line("t".repeat(200), { delayMs: 2000 })) },
    });
    expect(res.status, JSON.stringify(res.body).slice(0, 300)).toBe(200);
    expect((await patch({ boot: { speed: 4, hiddenChance: 100 } })).status).toBe(200);
  });

  it.each([
    ["enabled non booléen", { enabled: "oui" }, "boot.enabled"],
    ["welcomeText vide", { welcomeText: "" }, "boot.welcomeText"],
    ["welcomeText > 80", { welcomeText: "w".repeat(81) }, "boot.welcomeText"],
    ["showAvatar non booléen", { showAvatar: 1 }, "boot.showAvatar"],
    ["speed < 0.25", { speed: 0.2 }, "boot.speed"],
    ["speed > 4", { speed: 4.5 }, "boot.speed"],
    ["hiddenChance 1", { hiddenChance: 1 }, "boot.hiddenChance"],
    ["hiddenChance 101", { hiddenChance: 101 }, "boot.hiddenChance"],
    ["hiddenChance décimal", { hiddenChance: 2.5 }, "boot.hiddenChance"],
    ["lines non tableau", { lines: "x" }, "boot.lines"],
    ["501 lignes", { lines: Array.from({ length: 501 }, () => line("x")) }, "boot.lines"],
    ["text > 200", { lines: [line("x".repeat(201))] }, "boot.lines.0.text"],
    ["text absent", { lines: [{ color: "red" }] }, "boot.lines.0.text"],
    ["couleur inconnue", { lines: [line("x", { color: "orange" })] }, "boot.lines.0.color"],
    ["delayMs négatif", { lines: [line("x", { delayMs: -1 })] }, "boot.lines.0.delayMs"],
    ["delayMs > 2000", { lines: [line("x", { delayMs: 2001 })] }, "boot.lines.0.delayMs"],
    ["delayMs décimal", { lines: [line("x", { delayMs: 10.5 })] }, "boot.lines.0.delayMs"],
    ["hidden non booléen", { lines: [line("ok"), line("x", { hidden: "oui" })] }, "boot.lines.1.hidden"],
  ])("%s → 400 (%s), rien n'est modifié", async (_l, boot, path) => {
    const before = (await get()).boot;
    const res = await patch({ boot });
    expectApiError(res, 400, "VALIDATION_ERROR");
    expect(detailPaths(res)).toContain(path);
    expect((await get()).boot).toEqual(before);
  });

  it("boot {} ou null → 400 ; 401 sans jeton", async () => {
    expectApiError(await patch({ boot: {} }), 400, "VALIDATION_ERROR");
    expectApiError(await patch({ boot: null }), 400, "VALIDATION_ERROR");
    expectApiError(await patch({ boot: { enabled: false } }, false), 401, "UNAUTHORIZED");
    expect((await get()).boot.enabled).toBe(true);
  });
});

describe("CSP v1.8", () => {
  it("frame-src : 'self' + https: (v1.9, couvre youtube-nocookie) ; jamais http: ni joker", async () => {
    const csp = String((await request(ctx.app).get("/api/health")).headers["content-security-policy"] ?? "");
    const frame = csp.split(";").map((d) => d.trim()).find((d) => d.startsWith("frame-src "))?.split(/\s+/).slice(1) ?? [];
    expect(frame).toEqual(expect.arrayContaining(["'self'", "https:"]));
    for (const bad of ["*", "http:", "data:", "blob:"]) expect(frame).not.toContain(bad);
  });
});

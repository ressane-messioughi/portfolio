import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { bearer, buildApp, detailPaths, expectApiError, login } from "./helpers.js";

/** API v1.7 §6 bis — disposition du bureau (`desktop`) ; Spotify retiré en v1.7.1 (Q17). */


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
const item = (id: string, extra: Record<string, unknown> = {}) => ({ id, ...extra });
const DEFAULT_ITEM = { x: null, y: null, hidden: false, label: null, iconUrl: null };
const items = async () => (await get()).desktop.items as Array<Record<string, unknown>>;
const byId = async (id: string) => (await items()).find((i) => i.id === id);

describe("GET — défauts v1.7", () => {
  it("desktop { items: [], shortcuts: [] } ; plus de clé spotify (v1.7.1)", async () => {
    const s = await get();
    expect(s.desktop).toEqual({ items: [], shortcuts: [] });
    expect(s).not.toHaveProperty("spotify");
  });
});

describe("PATCH desktop.items — fusion par id", () => {
  it("création avec les défauts, puis fusion champ par champ ; ids absents inchangés", async () => {
    const a = await patch({ desktop: { items: [item("app:projects", { x: 10.5, y: 20 })] } });
    expect(a.status, JSON.stringify(a.body)).toBe(200);
    expect(a.body.desktop.items).toEqual([{ id: "app:projects", ...DEFAULT_ITEM, x: 10.5, y: 20 }]);

    await patch({ desktop: { items: [item("widget:photo", { hidden: true })] } });
    const b = await patch({ desktop: { items: [item("app:projects", { label: "Mes projets" })] } });
    expect(b.status).toBe(200);
    expect(await byId("app:projects")).toEqual({ id: "app:projects", ...DEFAULT_ITEM, x: 10.5, y: 20, label: "Mes projets" });
    expect(await byId("widget:photo")).toEqual({ id: "widget:photo", ...DEFAULT_ITEM, hidden: true });
  });

  it("null = retour au défaut du champ ; reset: true supprime la surcharge", async () => {
    await patch({ desktop: { items: [item("app:cv", { x: 50, y: 50, label: "CV", iconUrl: "/uploads/i.png" })] } });
    await patch({ desktop: { items: [item("app:cv", { x: null, label: null })] } });
    expect(await byId("app:cv")).toEqual({ id: "app:cv", ...DEFAULT_ITEM, y: 50, iconUrl: "/uploads/i.png" });
    const r = await patch({ desktop: { items: [{ id: "app:cv", reset: true }] } });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(await byId("app:cv")).toBeUndefined();
  });

  it("desktop sans items ni shortcuts (fusion d'objet) : { desktop: { shortcuts } } ne touche pas aux items", async () => {
    await patch({ desktop: { items: [item("widget:calendar", { hidden: true })] } });
    await patch({ desktop: { shortcuts: [] } });
    expect(await byId("widget:calendar")).toMatchObject({ hidden: true });
  });

  it("bornes : x/y 0 et 100 acceptés, label 40", async () => {
    const res = await patch({ desktop: { items: [item("app:blog", { x: 0, y: 100, label: "l".repeat(40) })] } });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
  });

  it.each([
    ["x < 0", { x: -1 }, "desktop.items.0.x"],
    ["y > 100", { y: 100.5 }, "desktop.items.0.y"],
    ["x non numérique", { x: "10" }, "desktop.items.0.x"],
    ["hidden non booléen", { hidden: "oui" }, "desktop.items.0.hidden"],
    ["label vide", { label: "" }, "desktop.items.0.label"],
    ["label > 40", { label: "l".repeat(41) }, "desktop.items.0.label"],
    ["iconUrl http", { iconUrl: "http://x.fr/i.png" }, "desktop.items.0.iconUrl"],
    ["iconUrl javascript:", { iconUrl: "javascript:alert(1)" }, "desktop.items.0.iconUrl"],
  ])("%s → 400 (%s)", async (_l, extra, path) => {
    const before = await get();
    const res = await patch({ desktop: { items: [item("app:projects", extra)] } });
    expectApiError(res, 400, "VALIDATION_ERROR");
    expect(detailPaths(res)).toContain(path);
    expect((await get()).desktop).toEqual(before.desktop);
  });

  it.each([
    ["préfixe inconnu", "dock:projects"],
    ["sans préfixe", "projects"],
    ["majuscules", "app:Projects"],
    ["> 40 après le préfixe", `app:${"a".repeat(41)}`],
  ])("id invalide (%s) → 400 sur desktop.items.0.id", async (_l, id) => {
    const res = await patch({ desktop: { items: [item(id, { hidden: true })] } });
    expectApiError(res, 400, "VALIDATION_ERROR");
    expect(detailPaths(res)).toContain("desktop.items.0.id");
  });

  it("doublon d'id dans le corps → 400, rien n'est modifié", async () => {
    const res = await patch({ desktop: { items: [item("app:cv", { hidden: true }), item("app:cv", { x: 1 })] } });
    expectApiError(res, 400, "VALIDATION_ERROR");
    expect(await items()).toEqual([]);
  });

  it("plus de 100 éléments après fusion → 400 ; 100 acceptés", async () => {
    const many = (from: number, n: number) => Array.from({ length: n }, (_, i) => item(`app:a${from + i}`, { hidden: true }));
    expect((await patch({ desktop: { items: many(0, 60) } })).status).toBe(200);
    expect((await patch({ desktop: { items: many(60, 40) } })).status).toBe(200);
    expect(await items()).toHaveLength(100);
    const over = await patch({ desktop: { items: many(100, 1) } });
    expectApiError(over, 400, "VALIDATION_ERROR");
    expect(await items()).toHaveLength(100);
    // Mettre à jour un id existant reste possible à 100.
    expect((await patch({ desktop: { items: [item("app:a0", { x: 5 })] } })).status).toBe(200);
  });

  it("401 sans jeton, état inchangé", async () => {
    expectApiError(await patch({ desktop: { items: [item("app:cv", { hidden: true })] } }, false), 401, "UNAUTHORIZED");
    expect(await items()).toEqual([]);
  });
});

describe("PATCH desktop.shortcuts — remplacement complet", () => {
  const sc = (id: string, action: Record<string, unknown>, extra: Record<string, unknown> = {}) => ({ id, label: `Raccourci ${id}`, action, ...extra });

  it("3 types d'action ; iconUrl par défaut null ; inSafari défaut false ; la liste est remplacée", async () => {
    const res = await patch({
      desktop: {
        shortcuts: [
          sc("projets", { type: "open-app", appId: "projects" }),
          sc("gh", { type: "open-url", url: "https://github.com/ressane-messioughi", inSafari: true }),
          sc("site", { type: "open-url", url: "https://ressane.fr" }),
          sc("cv", { type: "open-file", url: "/uploads/cv.pdf" }, { iconUrl: "/assets/pdf.png" }),
        ],
      },
    });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const list = res.body.desktop.shortcuts;
    expect(list.map((s: { id: string }) => s.id)).toEqual(["projets", "gh", "site", "cv"]);
    expect(list[0].iconUrl).toBeNull();
    expect(list[1].action.inSafari).toBe(true);
    expect(list[2].action.inSafari).toBe(false);
    expect(list[3]).toEqual({ id: "cv", label: "Raccourci cv", iconUrl: "/assets/pdf.png", action: { type: "open-file", url: "/uploads/cv.pdf" } });

    const replaced = await patch({ desktop: { shortcuts: [sc("seul", { type: "open-app", appId: "blog" })] } });
    expect(replaced.body.desktop.shortcuts.map((s: { id: string }) => s.id)).toEqual(["seul"]);
  });

  it("supprimer un raccourci supprime aussi la surcharge shortcut:<id>", async () => {
    await patch({ desktop: { shortcuts: [sc("a", { type: "open-app", appId: "cv" }), sc("b", { type: "open-app", appId: "blog" })] } });
    await patch({ desktop: { items: [item("shortcut:a", { x: 10, y: 10 }), item("shortcut:b", { x: 20, y: 20 }), item("app:cv", { hidden: true })] } });
    await patch({ desktop: { shortcuts: [sc("b", { type: "open-app", appId: "blog" })] } });
    const ids = (await items()).map((i) => i.id).sort();
    expect(ids).toEqual(["app:cv", "shortcut:b"]);
  });

  it.each([
    ["id invalide", [sc("Pas Bon", { type: "open-app", appId: "cv" })], "desktop.shortcuts.0.id"],
    ["label vide", [sc("a", { type: "open-app", appId: "cv" }, { label: "" })], "desktop.shortcuts.0.label"],
    ["label > 40", [sc("a", { type: "open-app", appId: "cv" }, { label: "x".repeat(41) })], "desktop.shortcuts.0.label"],
    ["type inconnu", [sc("a", { type: "exec", cmd: "ls" })], "desktop.shortcuts.0.action"],
    ["open-app appId invalide", [sc("a", { type: "open-app", appId: "CV!" })], "desktop.shortcuts.0.action.appId"],
    ["open-url http", [sc("a", { type: "open-url", url: "http://x.fr" })], "desktop.shortcuts.0.action.url"],
    ["open-url inSafari non booléen", [sc("a", { type: "open-url", url: "https://x.fr", inSafari: 1 })], "desktop.shortcuts.0.action.inSafari"],
    ["open-file relatif", [sc("a", { type: "open-file", url: "cv.pdf" })], "desktop.shortcuts.0.action.url"],
    ["iconUrl invalide", [sc("a", { type: "open-app", appId: "cv" }, { iconUrl: "data:image/png;base64,AA" })], "desktop.shortcuts.0.iconUrl"],
  ])("%s → 400", async (_l, shortcuts, path) => {
    const res = await patch({ desktop: { shortcuts } });
    expectApiError(res, 400, "VALIDATION_ERROR");
    expect(detailPaths(res).some((p) => p === path || p.startsWith(`${path}.`) || path.startsWith(p)), JSON.stringify(detailPaths(res))).toBe(true);
  });

  it("ids en doublon → 400 ; plus de 30 → 400 ; 30 acceptés", async () => {
    expectApiError(
      await patch({ desktop: { shortcuts: [sc("a", { type: "open-app", appId: "cv" }), sc("a", { type: "open-app", appId: "blog" })] } }),
      400,
      "VALIDATION_ERROR",
    );
    const n = (k: number) => Array.from({ length: k }, (_, i) => sc(`s${i}`, { type: "open-app", appId: "cv" }));
    expect((await patch({ desktop: { shortcuts: n(30) } })).status).toBe(200);
    expectApiError(await patch({ desktop: { shortcuts: n(31) } }), 400, "VALIDATION_ERROR");
    expect((await get()).desktop.shortcuts).toHaveLength(30);
  });

  it("desktop: {} ou desktop: null → 400", async () => {
    const empty = await patch({ desktop: {} });
    expectApiError(empty, 400, "VALIDATION_ERROR");
    expect(detailPaths(empty)).toContain("desktop");
    expectApiError(await patch({ desktop: null }), 400, "VALIDATION_ERROR");
  });
});

describe("Spotify retiré (v1.7.1)", () => {
  it("clé spotify envoyée avec un autre champ : ignorée, jamais renvoyée ; l'autre champ est appliqué", async () => {
    const res = await patch({ cvUrl: "/uploads/cv-v171.pdf", spotify: { enabled: true, embedUrl: "https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M" } });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body).not.toHaveProperty("spotify");
    expect(res.body.cvUrl).toBe("/uploads/cv-v171.pdf");
    const s = await get();
    expect(s).not.toHaveProperty("spotify");
    expect(JSON.stringify(s)).not.toContain("open.spotify.com");
  });
});

describe("CSP v1.7.1", () => {
  it("frame-src sans open.spotify.com, sans joker ; 'self' conservé (PDF)", async () => {
    const csp = String((await request(ctx.app).get("/api/health")).headers["content-security-policy"] ?? "");
    expect(csp).not.toContain("spotify");
    const frame = csp.split(";").map((d) => d.trim()).find((d) => d.startsWith("frame-src "))?.split(/\s+/).slice(1) ?? [];
    expect(frame).toContain("'self'");
    expect(frame).not.toContain("*");
    expect(frame).not.toContain("http:"); // v1.9 : 'https:' autorisé (Safari navigateur, settings-v19)
  });
});

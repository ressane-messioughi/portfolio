import { cpSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import request from "supertest";
import { afterEach, describe, expect, it } from "vitest";
import { createApp } from "../../server/src/app.js";
import { openDb } from "../../server/src/db/connection.js";
import { migrate } from "../../server/src/db/migrate.js";
import { bearer, buildApp, detailPaths, expectApiError, login } from "./helpers.js";
import { NOTICE_V111 } from "./v111.js";

/**
 * Q39 — API v1.11 révisée §6 bis : réglages `theme` (sans préréglage), `savedThemes` (thèmes nommés), `skull`, `assistant`,
 * `recommendations` (défauts, fusion par champ, 400) + migration de `privacy.noticeText` (base neuve → version 1).
 */

const NOTICE_V110 =
  "Ce portfolio enregistre votre parcours (pages, applications, commandes du Terminal, sites ouverts dans Safari, rejeu de session) pour l'améliorer. Aucun champ de formulaire n'est enregistré. En savoir plus";
const THEME = {
  highlightColor: "accent",
  materialOpacity: 0.72,
  materialBlurPx: 30,
  windowRadius: 10,
  shadows: "standard",
  fontScale: 1,
  increaseContrast: false,
  reduceTransparency: false,
  reduceMotion: false,
  dock: { size: 48, magnification: true, magnifiedSize: 80, position: "bottom" },
  menuBar: "translucent",
  trafficLights: "color",
  largeCursor: false,
};
const ASSISTANT = {
  name: "Ressane Code",
  command: "rcode",
  welcome: "Bienvenue dans Ressane Code. Pose-moi une question sur Ressane, ses projets ou ce portfolio. Tape `help` pour des idées.",
  defaultAnswer: "Je n'ai pas encore de réponse à ça. Essaie une autre formulation, ou écris à Ressane via l'app Contact.",
  typingSpeed: 60,
};
const ZONES: Record<string, { label: string; bones: number | null; muscles: number | null; text: string }> = {
  arm: { label: "Bras", bones: 1, muscles: 5, text: "Un seul os, l'humérus. Environ 5 muscles (approx.)." },
  forearm: { label: "Avant-bras", bones: 2, muscles: 20, text: "Deux os, le radius et l'ulna. Environ 20 muscles (approx.)." },
  carpals: { label: "Carpe", bones: 8, muscles: null, text: "Huit petits os forment le poignet." },
  metacarpals: { label: "Métacarpe", bones: 5, muscles: null, text: "Cinq métacarpiens, un par doigt." },
  fingers: { label: "Doigts", bones: 14, muscles: 34, text: "3 phalanges par doigt, 2 pour le pouce : 14 au total. Environ 34 muscles meuvent les doigts et le pouce (approx.)." },
  shoulder: { label: "Épaule", bones: null, muscles: null, text: "Articulation la plus mobile du corps." },
  elbow: { label: "Coude", bones: null, muscles: null, text: "Charnière entre le bras et l'avant-bras." },
  wrist: { label: "Poignet", bones: null, muscles: null, text: "Relie l'avant-bras aux 8 os du carpe." },
};

let ctx: ReturnType<typeof buildApp>;
let auth: { Authorization: string };
afterEach(() => ctx?.cleanup());
async function setup() {
  ctx = buildApp();
  auth = bearer(await login(ctx.app));
}
const patch = (b: unknown) => request(ctx.app).patch("/api/settings").set(auth).send(b as object);
const get = async () => (await request(ctx.app).get("/api/settings")).body;

describe("défauts v1.11 (GET public)", () => {
  it("theme : tous les champs par défaut, aucun `preset` ; savedThemes [] ; recommendations", async () => {
    await setup();
    const s = await get();
    expect(s.theme).toEqual(THEME);
    expect(s.theme).not.toHaveProperty("preset");
    expect(s.savedThemes).toEqual([]);
    expect(s.recommendations).toEqual({ enabled: true, notifyEmail: true, rejectedRetentionDays: 30, eraseEmailOnApproval: false });
  });

  it("base neuve : privacy = défaut v1.11, noticeVersion 1", async () => {
    await setup();
    expect((await get()).privacy).toMatchObject({ noticeText: NOTICE_V111, noticeVersion: 1 });
  });

  it("assistant : nom, commande, accueil, réponse par défaut, vitesse 60", async () => {
    await setup();
    expect((await get()).assistant).toEqual(ASSISTANT);
  });

  it("skull : titre, intro, disclaimer, 8 zones CONTENT §15 (os, muscles, texte)", async () => {
    await setup();
    const s = (await get()).skull;
    expect(s.title).toBe("Le bras et la main");
    expect(s.disclaimer).toBe("Représentation pédagogique stylisée — valeurs pédagogiques approximatives, sources variables");
    expect(s.intro).toBe("Du bras aux doigts, l'anatomie suit la suite de Fibonacci : 1, 1, 2, 3, 5, 8… 34.");
    expect(s.zones).toHaveLength(8);
    expect(s.zones.map((z: any) => z.id).sort()).toEqual(Object.keys(ZONES).sort());
    for (const z of s.zones) expect(z, z.id).toMatchObject(ZONES[z.id]);
    const fibo = Object.fromEntries(s.zones.map((z: any) => [z.id, z.fibonacci]));
    expect(fibo).toMatchObject({ arm: "1", forearm: "1, 2", carpals: "8", metacarpals: "5", fingers: "3, 5, 34" });
    for (const id of ["shoulder", "elbow", "wrist"]) expect(["", "—"]).toContain(fibo[id]);
  });
});

describe("PATCH : fusion par champ", () => {
  it("theme : un champ change, les autres restent ; dock fusionné par champ", async () => {
    await setup();
    let r = await patch({ theme: { shadows: "strong", windowRadius: 4 } });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.theme).toEqual({ ...THEME, shadows: "strong", windowRadius: 4 });
    r = await patch({ theme: { dock: { position: "left" } } });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.theme.dock).toEqual({ ...THEME.dock, position: "left" });
    expect(r.body.theme.shadows).toBe("strong");
    expect((await get()).theme.dock.position).toBe("left");
  });

  it("assistant : fusion par champ ; skull : zones remplacées entièrement", async () => {
    await setup();
    let r = await patch({ assistant: { typingSpeed: 0, name: "RC" } });
    expect(r.body.assistant).toEqual({ ...ASSISTANT, typingSpeed: 0, name: "RC" });
    r = await patch({ skull: { title: "Main", zones: [{ id: "arm", label: "Bras", text: "", bones: 1, muscles: null, fibonacci: "1" }] } });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.skull.title).toBe("Main");
    expect(r.body.skull.zones).toEqual([{ id: "arm", label: "Bras", text: "", bones: 1, muscles: null, fibonacci: "1" }]);
    expect(r.body.skull.disclaimer).toBe("Représentation pédagogique stylisée — valeurs pédagogiques approximatives, sources variables");
  });

  it("les réglages v1.10 ne sont pas touchés par un PATCH v1.11", async () => {
    await setup();
    const before = await get();
    await patch({ theme: { fontScale: 1.2 } });
    const after = await get();
    for (const k of ["accentColor", "cvButton", "visitorWidget", "analytics", "privacy"]) expect(after[k]).toEqual(before[k]);
  });

  it("bornes acceptées : opacity 0.4/1, blur 0/60, radius 0/20, fontScale 0.85/1.3, dock 32..96 / 48..128, typingSpeed 0/200, highlightColor preset", async () => {
    await setup();
    for (const theme of [
      { materialOpacity: 0.4, materialBlurPx: 0, windowRadius: 0, fontScale: 0.85, dock: { size: 32, magnifiedSize: 48 } },
      { materialOpacity: 1, materialBlurPx: 60, windowRadius: 20, fontScale: 1.3, dock: { size: 96, magnifiedSize: 128 } },
      { highlightColor: "graphite", shadows: "none", menuBar: "opaque", trafficLights: "graphite", largeCursor: true },
    ])
      expect((await patch({ theme })).status, JSON.stringify(theme)).toBe(200);
    expect((await patch({ assistant: { typingSpeed: 200 } })).status).toBe(200);
  });
});

describe("validations (400)", () => {
  const cases: Array<[string, Record<string, unknown>, string]> = [
    ["theme.highlightColor inconnu", { theme: { highlightColor: "fuchsia" } }, "theme.highlightColor"],
    ["theme.materialOpacity < 0.4", { theme: { materialOpacity: 0.39 } }, "theme.materialOpacity"],
    ["theme.materialOpacity > 1", { theme: { materialOpacity: 1.01 } }, "theme.materialOpacity"],
    ["theme.materialBlurPx > 60", { theme: { materialBlurPx: 61 } }, "theme.materialBlurPx"],
    ["theme.materialBlurPx < 0", { theme: { materialBlurPx: -1 } }, "theme.materialBlurPx"],
    ["theme.windowRadius > 20", { theme: { windowRadius: 21 } }, "theme.windowRadius"],
    ["theme.shadows inconnu", { theme: { shadows: "huge" } }, "theme.shadows"],
    ["theme.fontScale < 0.85", { theme: { fontScale: 0.8 } }, "theme.fontScale"],
    ["theme.fontScale > 1.3", { theme: { fontScale: 1.31 } }, "theme.fontScale"],
    ["theme.increaseContrast non booléen", { theme: { increaseContrast: "oui" } }, "theme.increaseContrast"],
    ["theme.dock.size < 32", { theme: { dock: { size: 31 } } }, "theme.dock.size"],
    ["theme.dock.size > 96", { theme: { dock: { size: 97 } } }, "theme.dock.size"],
    ["theme.dock.magnifiedSize > 128", { theme: { dock: { magnifiedSize: 129 } } }, "theme.dock.magnifiedSize"],
    ["theme.dock.position top", { theme: { dock: { position: "top" } } }, "theme.dock.position"],
    ["theme.menuBar inconnu", { theme: { menuBar: "transparent" } }, "theme.menuBar"],
    ["theme.trafficLights inconnu", { theme: { trafficLights: "mono" } }, "theme.trafficLights"],
    ["theme null", { theme: null }, "theme"],
    ["skull.title vide", { skull: { title: "" } }, "skull.title"],
    ["skull.title > 80", { skull: { title: "t".repeat(81) } }, "skull.title"],
    ["skull.intro > 2000", { skull: { intro: "i".repeat(2001) } }, "skull.intro"],
    ["skull.disclaimer vide", { skull: { disclaimer: "" } }, "skull.disclaimer"],
    ["skull.disclaimer > 200", { skull: { disclaimer: "d".repeat(201) } }, "skull.disclaimer"],
    ["skull.zones id inconnu", { skull: { zones: [{ id: "knee", label: "Genou", text: "", bones: null, muscles: null, fibonacci: "" }] } }, "skull.zones.0.id"],
    ["skull.zones ids en double", { skull: { zones: [1, 2].map(() => ({ id: "arm", label: "Bras", text: "", bones: 1, muscles: null, fibonacci: "" })) } }, "skull.zones"],
    ["skull.zones > 8", { skull: { zones: Array.from({ length: 9 }, () => ({ id: "arm", label: "Bras", text: "", bones: 1, muscles: null, fibonacci: "" })) } }, "skull.zones"],
    ["skull.zones label vide", { skull: { zones: [{ id: "arm", label: "", text: "", bones: 1, muscles: null, fibonacci: "" }] } }, "skull.zones.0.label"],
    ["skull.zones label > 40", { skull: { zones: [{ id: "arm", label: "l".repeat(41), text: "", bones: 1, muscles: null, fibonacci: "" }] } }, "skull.zones.0.label"],
    ["skull.zones bones > 100", { skull: { zones: [{ id: "arm", label: "Bras", text: "", bones: 101, muscles: null, fibonacci: "" }] } }, "skull.zones.0.bones"],
    ["skull.zones bones décimal", { skull: { zones: [{ id: "arm", label: "Bras", text: "", bones: 1.5, muscles: null, fibonacci: "" }] } }, "skull.zones.0.bones"],
    ["skull.zones muscles négatif", { skull: { zones: [{ id: "arm", label: "Bras", text: "", bones: 1, muscles: -1, fibonacci: "" }] } }, "skull.zones.0.muscles"],
    ["skull.zones fibonacci > 200", { skull: { zones: [{ id: "arm", label: "Bras", text: "", bones: 1, muscles: null, fibonacci: "f".repeat(201) }] } }, "skull.zones.0.fibonacci"],
    ["skull.zones text > 2000", { skull: { zones: [{ id: "arm", label: "Bras", text: "t".repeat(2001), bones: 1, muscles: null, fibonacci: "" }] } }, "skull.zones.0.text"],
    ["assistant.name vide", { assistant: { name: "" } }, "assistant.name"],
    ["assistant.name > 40", { assistant: { name: "n".repeat(41) } }, "assistant.name"],
    ["assistant.command majuscule", { assistant: { command: "RCode" } }, "assistant.command"],
    ["assistant.command chiffre initial", { assistant: { command: "1code" } }, "assistant.command"],
    ["assistant.command > 31", { assistant: { command: `r${"c".repeat(31)}` } }, "assistant.command"],
    ["assistant.welcome > 500", { assistant: { welcome: "w".repeat(501) } }, "assistant.welcome"],
    ["assistant.defaultAnswer vide", { assistant: { defaultAnswer: "" } }, "assistant.defaultAnswer"],
    ["assistant.defaultAnswer > 1000", { assistant: { defaultAnswer: "d".repeat(1001) } }, "assistant.defaultAnswer"],
    ["assistant.typingSpeed > 200", { assistant: { typingSpeed: 201 } }, "assistant.typingSpeed"],
    ["assistant.typingSpeed < 0", { assistant: { typingSpeed: -1 } }, "assistant.typingSpeed"],
  ];
  it.each(cases)("%s → path %s ; rien n'est appliqué", async (_l, body, p) => {
    await setup();
    const before = await get();
    const r = await patch(body);
    expectApiError(r, 400, "VALIDATION_ERROR");
    expect(detailPaths(r)).toContain(p);
    const after = await get();
    for (const k of ["theme", "skull", "assistant"]) expect(after[k]).toEqual(before[k]);
  });

  it("theme.preset (supprimé en v1.11 révisée) : refusé (400) ou ignoré, jamais stocké", async () => {
    await setup();
    const r = await patch({ theme: { preset: "dark" } });
    expect([200, 400]).toContain(r.status);
    expect((await get()).theme).not.toHaveProperty("preset");
  });

  it("anonyme → 401", async () => {
    await setup();
    expectApiError(await request(ctx.app).patch("/api/settings").send({ theme: { windowRadius: 4 } }), 401, "UNAUTHORIZED");
  });
});

describe("savedThemes (thèmes nommés)", () => {
  const named = (name: string, values: Record<string, unknown> = {}) => ({ name, values: { ...THEME, ...values } });

  it("PATCH remplace la liste entièrement ; values complètes et validées ; theme courant inchangé", async () => {
    await setup();
    let r = await patch({ savedThemes: [named("Sombre doux", { windowRadius: 14 }), named("Contraste", { increaseContrast: true })] });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.savedThemes.map((t: any) => t.name)).toEqual(["Sombre doux", "Contraste"]);
    expect(r.body.savedThemes[0].values).toEqual({ ...THEME, windowRadius: 14 });
    expect(r.body.theme).toEqual(THEME);
    r = await patch({ savedThemes: [named("Seul")] });
    expect(r.body.savedThemes.map((t: any) => t.name)).toEqual(["Seul"]);
    expect((await patch({ savedThemes: [] })).body.savedThemes).toEqual([]);
  });

  it("appliquer = PATCH { theme: values } : le thème courant prend les valeurs", async () => {
    await setup();
    const t = named("Grand", { fontScale: 1.2, dock: { ...THEME.dock, size: 64 } });
    await patch({ savedThemes: [t] });
    const r = await patch({ theme: t.values });
    expect(r.body.theme).toEqual(t.values);
  });

  it("20 thèmes maximum ; noms 1..40 ; doublon insensible à la casse → 400", async () => {
    await setup();
    expect((await patch({ savedThemes: Array.from({ length: 20 }, (_, i) => named(`T${i}`)) })).status).toBe(200);
    const cases: Array<[string, unknown]> = [
      ["21 thèmes", Array.from({ length: 21 }, (_, i) => named(`T${i}`))],
      ["nom vide", [named("")]],
      ["nom > 40", [named("n".repeat(41))]],
      ["doublon casse", [named("Nuit"), named("NUIT")]],
      ["values invalides", [named("X", { windowRadius: 99 })]],
      ["values avec chaîne CSS libre", [named("X", { materialOpacity: "calc(1)" })]],
      ["values absentes", [{ name: "X" }]],
      ["savedThemes non tableau", { name: "X" }],
    ];
    for (const [label, savedThemes] of cases) {
      const before = (await get()).savedThemes;
      const r = await patch({ savedThemes });
      expect(r.status, label).toBe(400);
      expect((await get()).savedThemes, `${label} : rien appliqué`).toEqual(before);
    }
    expect((await patch({ savedThemes: [named("n".repeat(40))] })).status, "nom de 40 caractères").toBe(200);
  });

  it("thème importé avec un champ inconnu → 400 ou champ ignoré, jamais stocké", async () => {
    await setup();
    const r = await patch({ savedThemes: [{ name: "Import", values: { ...THEME, injected: "url(https://evil.test)" } }] });
    expect([200, 400]).toContain(r.status);
    expect(JSON.stringify(await get())).not.toContain("evil.test");
  });
});

describe("recommendations (réglage)", () => {
  it("fusion par champ ; rejectedRetentionDays 1..365 ; booléens stricts", async () => {
    await setup();
    let r = await patch({ recommendations: { notifyEmail: false } });
    expect(r.status).toBe(200);
    expect(r.body.recommendations).toEqual({ enabled: true, notifyEmail: false, rejectedRetentionDays: 30, eraseEmailOnApproval: false });
    for (const v of [1, 365]) expect((await patch({ recommendations: { rejectedRetentionDays: v } })).status).toBe(200);
    for (const bad of [{ rejectedRetentionDays: 0 }, { rejectedRetentionDays: 366 }, { rejectedRetentionDays: 1.5 }, { enabled: "oui" }, { eraseEmailOnApproval: 1 }]) {
      const res = await patch({ recommendations: bad });
      expectApiError(res, 400, "VALIDATION_ERROR");
      expect(detailPaths(res)[0]).toMatch(/^recommendations\./);
    }
  });
});

describe("migration v1.11 de privacy.noticeText", () => {
  const src = path.join(path.dirname(fileURLToPath(import.meta.url)), "../../server/src/db/migrations");
  /** Base migrée jusqu'à la v1.10 (migrations < 021), `privacy` posé, puis migrations complètes ; renvoie le GET /api/settings. */
  async function migrateFrom(privacy: Record<string, unknown>) {
    const files = readdirSync(src).filter((f) => /^\d+_.+\.sql$/.test(f)).sort();
    expect(files.some((f) => Number(f.slice(0, 3)) >= 21), "migration(s) v1.11 présente(s) (≥ 021)").toBe(true);
    const partial = mkdtempSync(path.join(tmpdir(), "mig-v111-"));
    const db = openDb(":memory:");
    try {
      for (const f of files.filter((f) => Number(f.slice(0, 3)) < 21)) cpSync(path.join(src, f), path.join(partial, f));
      migrate(db, partial);
      const now = new Date().toISOString();
      db.prepare("INSERT OR IGNORE INTO site_settings (id, updated_at) VALUES (1, ?)").run(now);
      db.prepare("UPDATE site_settings SET privacy = ? WHERE id = 1").run(JSON.stringify(privacy));
      migrate(db, src);
      const probe = buildApp();
      const app = createApp({ config: probe.config, db } as never);
      const s = (await request(app).get("/api/settings")).body;
      probe.cleanup();
      return s;
    } finally {
      db.close();
      rmSync(partial, { recursive: true, force: true });
    }
  }

  it("texte égal à l'ancien défaut v1.10 → nouveau défaut v1.11 et noticeVersion + 1 (notification réaffichée)", async () => {
    const s = await migrateFrom({ noticeText: NOTICE_V110, noticeVersion: 1, controllerName: "Ressane Messioughi", contactEmail: "rgpd@ressane.test" });
    expect(s.privacy).toEqual({ noticeText: NOTICE_V111, noticeVersion: 2, controllerName: "Ressane Messioughi", contactEmail: "rgpd@ressane.test" });
  });

  it("texte personnalisé → conservé, version inchangée", async () => {
    const s = await migrateFrom({ noticeText: "Mon texte à moi.", noticeVersion: 4, controllerName: "R. M.", contactEmail: null });
    expect(s.privacy).toEqual({ noticeText: "Mon texte à moi.", noticeVersion: 4, controllerName: "R. M.", contactEmail: null });
  });

  it("ancien défaut avec version déjà > 1 → remplacé, version + 1", async () => {
    const s = await migrateFrom({ noticeText: NOTICE_V110, noticeVersion: 3, controllerName: "Ressane Messioughi", contactEmail: null });
    expect(s.privacy).toMatchObject({ noticeText: NOTICE_V111, noticeVersion: 4 });
  });
});

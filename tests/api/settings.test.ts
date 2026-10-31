import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../../server/src/app.js";
import { loadConfig } from "../../server/src/config/env.js";
import { openDb } from "../../server/src/db/connection.js";
import { migrate } from "../../server/src/db/migrate.js";
import { DEFAULT_LINKEDIN } from "../../server/src/schemas/settings.js";
import { baseEnv } from "./env.js";
import { ISO_RE, bearer, buildApp, detailPaths, expectApiError, login } from "./helpers.js";

/** API v1.5 §6 bis — Apparence et bureau configurables (Q12) ; défauts alignés sur la v1.6 (Q13 : settings-v16.test.ts). */


const DEFAULTS = {
  wallpaperMode: "scene",
  wallpaperScene: "city-night",
  wallpaperImageUrl: null,
  wallpaperVideoUrl: null, // v1.6
  wallpaperVideoPosterUrl: null, // v1.6
  avatarUrl: null,
  cvUrl: "/assets/CV-MESSIOUGHI-RESSANE.pdf", // v1.6
  photoWidget: { enabled: true, imageUrl: null, size: "medium", gallery: [], autoplay: true },
  headline: {
    enabled: true,
    backdrop: "glass", // v1.6
    title: "Ressane Messioughi",
    subtitle: "Développeur Web Junior · React · Node.js · Express",
  },
  widgets: { calendar: true, skills: { enabled: true, ios: true, title: "Compétences", size: "small", items: [], showLabels: true, background: "glass" }, custom: [] },
  desktop: { items: [], shortcuts: [] }, // v1.7
  linkedin: DEFAULT_LINKEDIN, // v1.9 — contenu exact (CONTENT §12) vérifié indépendamment par settings-v19.test.ts
  // v1.10 (settings-v110.test.ts)
  accentColor: "orange",
  cvButton: { enabled: true, label: "Télécharger le CV (PDF)", desktopPlacement: "headline", ios: true },
  visitorWidget: { enabled: true, ios: true, showToday: true },
  wallpaperSlideshow: { enabled: false, default: false, images: [], intervalSec: 15 }, // v1.13
  analytics: { enabled: true, retentionMonths: 13, historyRetentionDays: 90, replayEnabled: true, replayRetentionDays: 30, replayQuotaMb: 1024 },
  // `privacy` (texte CONTENT §11, noticeVersion) : couvert par settings-v110.test.ts, retiré par withoutDate
  // v1.11 : `theme`, `skull`, `assistant` couverts par settings-v111.test.ts, retirés par withoutDate
  // v1.12 : `statusBar` (connections.test.ts) et `voice` (voice.test.ts), retirés par withoutDate
};
const IMAGE_REQUIRED = "Choisissez une image de fond d'écran.";

let ctx: ReturnType<typeof buildApp>;
let auth: { Authorization: string };
afterEach(() => ctx?.cleanup());

const get = async () => (await request(ctx.app).get("/api/settings")).body;
const patch = (body: unknown, withAuth = true) => {
  const r = request(ctx.app).patch("/api/settings");
  return (withAuth ? r.set(auth) : r).send(body as object);
};
/** Retire updatedAt, `boot` (v1.8, couvert par settings-v18.test.ts) et `imageVariants` (v1.8.1, couvert par images.test.ts). */
const withoutDate = (s: Record<string, unknown>) => {
  const { updatedAt: _u, boot: _b, imageVariants: _iv, privacy: _p, theme: _t, savedThemes: _st, skull: _s, assistant: _a, recommendations: _r, statusBar: _sb, voice: _vo, ...rest } = s;
  return rest;
};

describe(`GET /api/settings (v1.5)`, () => {
  beforeEach(() => {
    ctx = buildApp();
  });

  it("200 public, complet, valeurs par défaut, jamais \"three\"", async () => {
    const res = await request(ctx.app).get("/api/settings");
    expect(res.status).toBe(200);
    expect(withoutDate(res.body)).toEqual(DEFAULTS);
    expect(res.body.updatedAt).toMatch(ISO_RE);
  });

  it("base v1.3 contenant wallpaperMode = \"three\" → relue \"scene\"", async () => {
    const db = openDb(":memory:");
    migrate(db);
    try {
      db.pragma("ignore_check_constraints = ON");
      db.prepare("UPDATE site_settings SET wallpaper_mode = 'three' WHERE id = 1").run();
      db.pragma("ignore_check_constraints = OFF");
      const app = createApp({ config: loadConfig(baseEnv()), db });
      const res = await request(app).get("/api/settings");
      expect(res.status).toBe(200);
      expect(res.body.wallpaperMode).toBe("scene");
      expect(JSON.stringify(res.body)).not.toContain('"three"');
    } finally {
      db.close();
    }
  });
});

describe(`PATCH /api/settings (v1.5)`, () => {
  beforeEach(async () => {
    ctx = buildApp();
    auth = bearer(await login(ctx.app));
  });

  it("401 sans jeton, état inchangé", async () => {
    expectApiError(await patch({ wallpaperScene: "aube" }, false), 401, "UNAUTHORIZED");
    expect((await get()).wallpaperScene).toBe("city-night");
  });

  it("alias \"three\" accepté en PATCH, stocké et renvoyé \"scene\"", async () => {
    await patch({ wallpaperMode: "image", wallpaperImageUrl: "/uploads/w.png" });
    const res = await patch({ wallpaperMode: "three" });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.wallpaperMode).toBe("scene");
    expect((await get()).wallpaperMode).toBe("scene");
  });

  it("changer de scène ; réponse = état complet, persistant", async () => {
    const res = await patch({ wallpaperScene: "nebuleuse" });
    expect(res.status).toBe(200);
    expect(withoutDate(res.body)).toEqual({ ...DEFAULTS, wallpaperScene: "nebuleuse" });
    expect(await get()).toEqual(res.body);
  });

  it("fusion partielle : { photoWidget: { size } } ne touche ni enabled ni imageUrl", async () => {
    await patch({ photoWidget: { enabled: false, imageUrl: "/uploads/p.png" } });
    const res = await patch({ photoWidget: { size: "large" } });
    expect(res.status).toBe(200);
    expect(res.body.photoWidget).toEqual({ enabled: false, imageUrl: "/uploads/p.png", size: "large", gallery: [], autoplay: true });
    expect(res.body.headline).toEqual(DEFAULTS.headline);
  });

  it("fusion partielle : headline.title seul ; subtitle \"\" → null ; null efface", async () => {
    const a = await patch({ headline: { title: "  Bonjour  " } });
    expect(a.status).toBe(200);
    expect(a.body.headline).toEqual({ ...DEFAULTS.headline, title: "Bonjour" });
    const b = await patch({ headline: { subtitle: "" } });
    expect(b.body.headline).toEqual({ ...DEFAULTS.headline, title: "Bonjour", subtitle: null });
    await patch({ headline: { subtitle: "Sous-titre" } });
    const c = await patch({ headline: { subtitle: null } });
    expect(c.body.headline.subtitle).toBeNull();
  });

  it("widgets.calendar false ; clé inconnue dans widgets ignorée", async () => {
    const res = await patch({ widgets: { calendar: false, meteo: true } });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.widgets).toEqual({ ...DEFAULTS.widgets, calendar: false });
  });

  it("désactiver widget photo, texte d'accueil et calendrier en une requête", async () => {
    const res = await patch({ photoWidget: { enabled: false }, headline: { enabled: false }, widgets: { calendar: false } });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      photoWidget: { enabled: false, size: "medium", imageUrl: null, gallery: [], autoplay: true },
      headline: { enabled: false, title: DEFAULTS.headline.title },
      widgets: { calendar: false },
    });
  });

  it("v1.13 : widget Compétences et widgets personnalisés (validation, doublons, image)", async () => {
    const custom = {
      id: "dispo",
      kind: "countdown",
      enabled: true,
      ios: true,
      title: "Disponible",
      text: "Prochain poste",
      url: null,
      imageUrl: "/uploads/w.png",
      date: "2027-01-05T09:00:00.000Z",
      timezone: null,
      items: [],
      size: "wide",
      background: "color",
      color: "#ff9500",
    };
    const ok = await patch({ widgets: { skills: { ...DEFAULTS.widgets.skills, items: ["React", "Docker"], size: "wide" }, custom: [custom] } });
    expect(ok.status, JSON.stringify(ok.body)).toBe(200);
    expect(ok.body.widgets.skills.items).toEqual(["React", "Docker"]);
    expect(ok.body.widgets.custom).toEqual([custom]);
    expect((await patch({ widgets: { custom: [custom, custom] } })).status).toBe(400);
    expect((await patch({ widgets: { custom: [{ ...custom, kind: "meteo" }] } })).status).toBe(400);
    expect((await patch({ widgets: { custom: [{ ...custom, url: "javascript:alert(1)" }] } })).status).toBe(400);
    expect((await patch({ widgets: { custom: [{ ...custom, color: "red" }] } })).status).toBe(400);
  });

  it("photoWidget.imageUrl : URL valide acceptée, null efface", async () => {
    expect((await patch({ photoWidget: { imageUrl: "https://cdn.example.com/p.jpg" } })).body.photoWidget.imageUrl).toBe(
      "https://cdn.example.com/p.jpg",
    );
    expect((await patch({ photoWidget: { imageUrl: null } })).body.photoWidget.imageUrl).toBeNull();
    const g = await patch({ photoWidget: { gallery: ["/uploads/a.png", "https://cdn.example.com/b.jpg"], autoplay: false } });
    expect(g.body.photoWidget.gallery).toEqual(["/uploads/a.png", "https://cdn.example.com/b.jpg"]);
    expect(g.body.photoWidget.autoplay).toBe(false);
    expect((await patch({ photoWidget: { gallery: ["javascript:alert(1)"] } })).status).toBe(400);
    expect((await patch({ photoWidget: { gallery: Array(12).fill("/uploads/a.png") } })).status).toBe(400);
  });

  it("{} → 400 « Données invalides. » + détail path \"\" (convention PATCH, API v1.5.2 §0)", async () => {
    const res = await patch({});
    expectApiError(res, 400, "VALIDATION_ERROR");
    expect(res.body.error.message).toBe("Données invalides.");
    expect(res.body.error.details).toHaveLength(1);
    expect(res.body.error.details[0]).toEqual({ path: "", message: "Au moins un champ à modifier est requis." });
  });

  it("photoWidget: null / widgets avec seulement une clé inconnue → 400", async () => {
    const a = await patch({ photoWidget: null });
    expectApiError(a, 400, "VALIDATION_ERROR");
    expect(detailPaths(a)).toContain("photoWidget");
    const b = await patch({ widgets: { meteo: true } });
    expectApiError(b, 400, "VALIDATION_ERROR");
    expect(detailPaths(b)).toContain("widgets");
  });

  it.each([
    [{ headline: { title: "" } }, "headline.title", "Le titre est obligatoire."],
    [{ headline: { title: "a".repeat(81) } }, "headline.title", "Le titre doit contenir au plus 80 caractères."],
    [{ headline: { subtitle: "a".repeat(161) } }, "headline.subtitle", "Le sous-titre doit contenir au plus 160 caractères."],
    [{ wallpaperScene: "A" }, "wallpaperScene", "Identifiant de scène invalide : minuscules, chiffres et tirets (40 au plus)."],
    [{ photoWidget: { size: "xl" } }, "photoWidget.size", "Valeur attendue : small, medium ou large."],
    [{ widgets: { calendar: "oui" } }, "widgets.calendar", "Booléen attendu (true ou false)."],
  ])("message FR %j", async (body, path, message) => {
    const res = await patch(body);
    expect(res.body.error.details).toContainEqual({ path, message });
  });

  it.each(["headline", "photoWidget", "widgets"])("objet imbriqué vide { %s: {} } → 400 (path %s)", async (key) => {
    const res = await patch({ [key]: {} });
    expectApiError(res, 400, "VALIDATION_ERROR");
    expect(detailPaths(res)).toContain(key);
  });

  it.each([
    [{ wallpaperScene: "City-Night" }, "wallpaperScene"],
    [{ wallpaperScene: "a b" }, "wallpaperScene"],
    [{ wallpaperScene: "" }, "wallpaperScene"],
    [{ wallpaperScene: "a".repeat(41) }, "wallpaperScene"],
    [{ wallpaperScene: "../x" }, "wallpaperScene"],
    [{ photoWidget: { size: "xl" } }, "photoWidget.size"],
    [{ photoWidget: { enabled: "true" } }, "photoWidget.enabled"],
    [{ photoWidget: { enabled: 1 } }, "photoWidget.enabled"],
    [{ photoWidget: { imageUrl: "http://x.fr/a.png" } }, "photoWidget.imageUrl"],
    [{ photoWidget: { imageUrl: "/uploads/../db.sqlite" } }, "photoWidget.imageUrl"],
    [{ headline: { title: "" } }, "headline.title"],
    [{ headline: { title: "   " } }, "headline.title"],
    [{ headline: { title: null } }, "headline.title"],
    [{ headline: { title: "a".repeat(81) } }, "headline.title"],
    [{ headline: { subtitle: "a".repeat(161) } }, "headline.subtitle"],
    [{ headline: { enabled: "false" } }, "headline.enabled"],
    [{ widgets: { calendar: "yes" } }, "widgets.calendar"],
    [{ widgets: { calendar: null } }, "widgets.calendar"],
    [{ wallpaperImageUrl: "/images/a.png" }, "wallpaperImageUrl"],
    [{ avatarUrl: "javascript:alert(1)" }, "avatarUrl"],
    [{ avatarUrl: `https://x.fr/${"a".repeat(500)}` }, "avatarUrl"],
    [{ photoWidget: "large" }, "photoWidget"],
  ])("400 %j → path %s, état inchangé", async (body, path) => {
    const before = await get();
    const res = await patch(body);
    expectApiError(res, 400, "VALIDATION_ERROR");
    expect(detailPaths(res)).toContain(path);
    expect(await get()).toEqual(before);
  });

  it("bornes acceptées : title 80, subtitle 160, scène 40 caractères", async () => {
    const res = await patch({ headline: { title: "t".repeat(80), subtitle: "s".repeat(160) }, wallpaperScene: "a-1".padEnd(40, "z") });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
  });

  it("scène inconnue du client mais au bon format : acceptée (le client retombe sur city-night)", async () => {
    expect((await patch({ wallpaperScene: "scene-du-futur-2030" })).status).toBe(200);
  });

  it("mode image sans image : 400 (initial et après fusion), message FR, état inchangé", async () => {
    const a = await patch({ wallpaperMode: "image" });
    expectApiError(a, 400, "VALIDATION_ERROR");
    expect(a.body.error.details).toContainEqual(expect.objectContaining({ path: "wallpaperImageUrl", message: IMAGE_REQUIRED }));

    expect((await patch({ wallpaperMode: "image", wallpaperImageUrl: "/uploads/w.png" })).status).toBe(200);
    const b = await patch({ wallpaperImageUrl: null });
    expectApiError(b, 400, "VALIDATION_ERROR");
    expect(b.body.error.details).toContainEqual(expect.objectContaining({ path: "wallpaperImageUrl", message: IMAGE_REQUIRED }));
    expect(await get()).toMatchObject({ wallpaperMode: "image", wallpaperImageUrl: "/uploads/w.png" });
  });

  it("réinitialiser tout aux valeurs par défaut", async () => {
    await patch({
      wallpaperMode: "image",
      wallpaperImageUrl: "/uploads/w.png",
      wallpaperScene: "lagon",
      avatarUrl: "/uploads/a.png",
      photoWidget: { enabled: false, imageUrl: "/uploads/p.png", size: "small" },
      headline: { enabled: false, title: "X", subtitle: null },
      widgets: { calendar: false },
    });
    const res = await patch(DEFAULTS);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(withoutDate(res.body)).toEqual(DEFAULTS);
  });
});

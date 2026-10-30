import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { bearer, buildApp, detailPaths, expectApiError, login } from "./helpers.js";

/** API v1.6 §6 bis — fond vidéo, CV remplaçable, fond du texte d'accueil (Q13, partie settings). */

const CV_DEFAULT = "/assets/CV-MESSIOUGHI-RESSANE.pdf";
const VIDEO_REQUIRED = "Choisissez une vidéo de fond d'écran.";

let ctx: ReturnType<typeof buildApp>;
let auth: { Authorization: string };
afterEach(() => ctx?.cleanup());
beforeEach(async () => {
  ctx = buildApp();
  auth = bearer(await login(ctx.app));
});

const get = async () => (await request(ctx.app).get("/api/settings")).body;
const patch = (body: unknown) => request(ctx.app).patch("/api/settings").set(auth).send(body as object);

describe("GET /api/settings — nouveaux défauts v1.6", () => {
  it("vidéo null, poster null, cvUrl par défaut, headline.backdrop = glass", async () => {
    const s = await get();
    expect(s.wallpaperVideoUrl).toBeNull();
    expect(s.wallpaperVideoPosterUrl).toBeNull();
    expect(s.cvUrl).toBe(CV_DEFAULT);
    expect(s.headline.backdrop).toBe("glass");
  });
});

describe("PATCH /api/settings — fond vidéo (v1.6)", () => {
  it("mode video sans URL (initial) → 400 sur wallpaperVideoUrl, message FR, état inchangé", async () => {
    const before = await get();
    const res = await patch({ wallpaperMode: "video" });
    expectApiError(res, 400, "VALIDATION_ERROR");
    expect(detailPaths(res)).toContain("wallpaperVideoUrl");
    expect(res.body.error.details.find((d: { path: string }) => d.path === "wallpaperVideoUrl").message).toBe(VIDEO_REQUIRED);
    expect(await get()).toEqual(before);
  });

  it("mode video + URL → 200 ; poster facultatif ; puis effacer l'URL en restant en video → 400 (après fusion)", async () => {
    const ok = await patch({ wallpaperMode: "video", wallpaperVideoUrl: "/uploads/fond.mp4" });
    expect(ok.status, JSON.stringify(ok.body)).toBe(200);
    expect(ok.body.wallpaperMode).toBe("video");
    expect(ok.body.wallpaperVideoUrl).toBe("/uploads/fond.mp4");
    expect(ok.body.wallpaperVideoPosterUrl).toBeNull();

    const poster = await patch({ wallpaperVideoPosterUrl: "https://cdn.example.com/poster.jpg" });
    expect(poster.status).toBe(200);
    expect(poster.body.wallpaperVideoPosterUrl).toBe("https://cdn.example.com/poster.jpg");

    const cleared = await patch({ wallpaperVideoUrl: null });
    expectApiError(cleared, 400, "VALIDATION_ERROR");
    expect(detailPaths(cleared)).toContain("wallpaperVideoUrl");
    expect((await get()).wallpaperVideoUrl).toBe("/uploads/fond.mp4");
  });

  it("changer de mode ne vide jamais les URL des autres modes", async () => {
    await patch({ wallpaperMode: "image", wallpaperImageUrl: "/uploads/fond.png" });
    const v = await patch({ wallpaperMode: "video", wallpaperVideoUrl: "/assets/fond.webm" });
    expect(v.status).toBe(200);
    expect(v.body.wallpaperImageUrl).toBe("/uploads/fond.png");
    const back = await patch({ wallpaperMode: "scene" });
    expect(back.status).toBe(200);
    expect(back.body.wallpaperImageUrl).toBe("/uploads/fond.png");
    expect(back.body.wallpaperVideoUrl).toBe("/assets/fond.webm");
  });

  it.each([
    ["http (non https)", "http://cdn.example.com/v.mp4"],
    ["chemin relatif", "fond.mp4"],
    ["javascript:", "javascript:alert(1)"],
    ["> 500 caractères", `https://cdn.example.com/${"a".repeat(500)}.mp4`],
  ])("wallpaperVideoUrl invalide (%s) → 400", async (_label, url) => {
    const res = await patch({ wallpaperVideoUrl: url });
    expectApiError(res, 400, "VALIDATION_ERROR");
    expect(detailPaths(res)).toContain("wallpaperVideoUrl");
  });

  it("wallpaperVideoPosterUrl invalide → 400 ; null efface", async () => {
    expectApiError(await patch({ wallpaperVideoPosterUrl: "ftp://x/y.jpg" }), 400, "VALIDATION_ERROR");
    await patch({ wallpaperVideoPosterUrl: "/uploads/p.jpg" });
    const res = await patch({ wallpaperVideoPosterUrl: null });
    expect(res.status).toBe(200);
    expect(res.body.wallpaperVideoPosterUrl).toBeNull();
  });

  it("wallpaperMode inconnu → 400", async () => {
    const res = await patch({ wallpaperMode: "gif" });
    expectApiError(res, 400, "VALIDATION_ERROR");
    expect(detailPaths(res)).toContain("wallpaperMode");
  });
});

describe("PATCH /api/settings — cvUrl (v1.6, non nullable)", () => {
  it("cvUrl valide (uploads, https) → 200 ; retour au défaut", async () => {
    expect((await patch({ cvUrl: "/uploads/cv.pdf" })).body.cvUrl).toBe("/uploads/cv.pdf");
    expect((await patch({ cvUrl: "https://cdn.example.com/cv.pdf" })).body.cvUrl).toBe("https://cdn.example.com/cv.pdf");
    expect((await patch({ cvUrl: CV_DEFAULT })).body.cvUrl).toBe(CV_DEFAULT);
  });

  it.each([
    ["null", null],
    ["chaîne vide", ""],
    ["http", "http://example.com/cv.pdf"],
    ["relatif", "cv.pdf"],
  ])("cvUrl %s → 400, valeur inchangée", async (_label, value) => {
    const res = await patch({ cvUrl: value });
    expectApiError(res, 400, "VALIDATION_ERROR");
    expect(detailPaths(res)).toContain("cvUrl");
    expect((await get()).cvUrl).toBe(CV_DEFAULT);
  });
});

describe("PATCH /api/settings — headline.backdrop (v1.6)", () => {
  it("none puis glass ; fusion : ne touche pas title/subtitle/enabled", async () => {
    const before = (await get()).headline;
    const res = await patch({ headline: { backdrop: "none" } });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.headline).toEqual({ ...before, backdrop: "none" });
    expect((await patch({ headline: { backdrop: "glass" } })).body.headline.backdrop).toBe("glass");
  });

  it.each([["blur"], [""], [null], [true]])("backdrop %j → 400 sur headline.backdrop", async (value) => {
    const res = await patch({ headline: { backdrop: value } });
    expectApiError(res, 400, "VALIDATION_ERROR");
    expect(detailPaths(res)).toContain("headline.backdrop");
    expect((await get()).headline.backdrop).toBe("glass");
  });
});

import { existsSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import request from "supertest";
import { afterEach, describe, expect, it } from "vitest";
import sharp from "sharp";
import { PNG_1PX, SVG_XSS, bearer, buildApp, expectApiError, login } from "./helpers.js";

let ctx: ReturnType<typeof buildApp>;
afterEach(() => ctx?.cleanup());

const UUID_FILE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(png|jpe?g|webp|gif|avif)$/;

describe("POST /api/uploads", () => {
  it("201 : PNG accepté, nom UUID, servi sur /uploads/<fichier>", async () => {
    ctx = buildApp();
    const token = await login(ctx.app);
    const res = await request(ctx.app)
      .post("/api/uploads")
      .set(bearer(token))
      .attach("file", PNG_1PX, { filename: "../../../etc/mon image.png", contentType: "image/png" });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(res.body.filename).toMatch(UUID_FILE);
    expect(res.body.url).toBe(`/uploads/${res.body.filename}`);
    // v1.8.1 : l'original est réécrit (métadonnées retirées) → size = taille du fichier stocké.
    expect(res.body.size).toBe(statSync(path.join(ctx.uploadDir, res.body.filename)).size);
    expect(res.body.mimeType).toBe("image/png");
    // stocké dans UPLOAD_DIR, nom d'origine jamais utilisé
    expect(existsSync(path.join(ctx.uploadDir, res.body.filename))).toBe(true);
    expect(readdirSync(ctx.uploadDir).some((f) => f.includes("mon image"))).toBe(false);

    const served = await request(ctx.app).get(res.body.url);
    expect(served.status).toBe(200);
    expect(served.headers["content-type"]).toMatch(/image\/png/);
    expect((served.body as Buffer).length).toBe(res.body.size);
  });

  it("400 VALIDATION_ERROR si champ file absent", async () => {
    ctx = buildApp();
    const token = await login(ctx.app);
    const res = await request(ctx.app).post("/api/uploads").set(bearer(token)).field("autre", "x");
    expectApiError(res, 400, "VALIDATION_ERROR");
  });

  it("415 : SVG refusé (MIME svg)", async () => {
    ctx = buildApp();
    const token = await login(ctx.app);
    const res = await request(ctx.app)
      .post("/api/uploads")
      .set(bearer(token))
      .attach("file", SVG_XSS, { filename: "x.svg", contentType: "image/svg+xml" });
    expectApiError(res, 415, "UNSUPPORTED_MEDIA_TYPE");
    expect(readdirSync(ctx.uploadDir)).toHaveLength(0);
  });

  it("415 : extension et MIME doivent tous deux être autorisés", async () => {
    ctx = buildApp();
    const token = await login(ctx.app);
    const svgAsPng = await request(ctx.app)
      .post("/api/uploads")
      .set(bearer(token))
      .attach("file", SVG_XSS, { filename: "x.svg", contentType: "image/png" });
    expectApiError(svgAsPng, 415, "UNSUPPORTED_MEDIA_TYPE");
    const htmlAsPng = await request(ctx.app)
      .post("/api/uploads")
      .set(bearer(token))
      .attach("file", Buffer.from("<html></html>"), { filename: "x.png", contentType: "text/html" });
    expectApiError(htmlAsPng, 415, "UNSUPPORTED_MEDIA_TYPE");
    const exe = await request(ctx.app)
      .post("/api/uploads")
      .set(bearer(token))
      .attach("file", Buffer.from("MZ"), { filename: "x.exe", contentType: "application/octet-stream" });
    expectApiError(exe, 415, "UNSUPPORTED_MEDIA_TYPE");
  });

  it("413 PAYLOAD_TOO_LARGE au-delà de uploadMaxBytes", async () => {
    ctx = buildApp({ uploadMaxBytes: 1024 });
    const token = await login(ctx.app);
    const big = Buffer.concat([PNG_1PX, Buffer.alloc(4096)]);
    const res = await request(ctx.app)
      .post("/api/uploads")
      .set(bearer(token))
      .attach("file", big, { filename: "big.png", contentType: "image/png" });
    expectApiError(res, 413, "PAYLOAD_TOO_LARGE");
  });

  it("401 sans jeton (et rien n'est écrit)", async () => {
    ctx = buildApp();
    const res = await request(ctx.app)
      .post("/api/uploads")
      .attach("file", PNG_1PX, { filename: "a.png", contentType: "image/png" });
    expectApiError(res, 401, "UNAUTHORIZED");
    expect(readdirSync(ctx.uploadDir)).toHaveLength(0);
  });

  it("429 au-delà de la limite d'upload", async () => {
    ctx = buildApp({ rateLimits: { upload: { windowMs: 60_000, max: 1 } } });
    const token = await login(ctx.app);
    const send = () =>
      request(ctx.app)
        .post("/api/uploads")
        .set(bearer(token))
        .attach("file", PNG_1PX, { filename: "a.png", contentType: "image/png" });
    expect((await send()).status).toBe(201);
    expectApiError(await send(), 429, "RATE_LIMITED");
  });
});

describe("GET /uploads (statique)", () => {
  it("fichier inexistant → 404 ; pas de traversée de chemin", async () => {
    ctx = buildApp();
    expect((await request(ctx.app).get("/uploads/inexistant.png")).status).toBe(404);
    const trav = await request(ctx.app).get("/uploads/..%2f..%2fpackage.json");
    expect(trav.status).not.toBe(200);
    expect(trav.text).not.toContain('"dependencies"');
  });
});

/** API v1.3.1 §3 bis : contrôle de la signature binaire (octets magiques) et cache long des fichiers servis. */
describe("POST /api/uploads — signature binaire (v1.3.1)", () => {
  const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(32)]);
  const WEBP = Buffer.concat([Buffer.from("RIFF"), Buffer.from([0x10, 0, 0, 0]), Buffer.from("WEBPVP8 "), Buffer.alloc(16)]);
  const AVIF = Buffer.concat([Buffer.from([0, 0, 0, 0x1c]), Buffer.from("ftypavif"), Buffer.alloc(4), Buffer.from("avifmif1"), Buffer.alloc(16)]);
  const send = async (buf: Buffer, filename: string, contentType: string) => {
    const token = await login(ctx.app);
    return request(ctx.app).post("/api/uploads").set(bearer(token)).attach("file", buf, { filename, contentType });
  };
  const MSG = "Type de fichier non autorisé. Formats acceptés : JPEG, PNG, WebP, GIF, AVIF, MP4, WebM, PDF, MP3, M4A, AAC, OGG, WAV, FLAC."; // v1.7.1

  it.each([
    ["PNG (en-tête valide + octets aléatoires)", Buffer.concat([PNG_1PX.subarray(0, 8), Buffer.from(Array.from({ length: 300 }, (_, i) => (i * 97 + 13) % 256))]), "a.png", "image/png"],
    ["JPEG", JPEG, "a.jpg", "image/jpeg"],
    ["WebP", WEBP, "a.webp", "image/webp"],
    ["AVIF", AVIF, "a.avif", "image/avif"],
  ])("415 (v1.8.1) : signature %s valide mais image indécodable, « Image illisible ou corrompue. », fichier supprimé", async (_label, buf, filename, mime) => {
    ctx = buildApp();
    const res = await send(buf, filename, mime);
    expectApiError(res, 415, "UNSUPPORTED_MEDIA_TYPE");
    expect(res.body.error.message).toBe("Image illisible ou corrompue.");
    expect(readdirSync(ctx.uploadDir)).toEqual([]);
  });

  it("GIF à signature valide mais tronqué : 415 « Image illisible ou corrompue. » (v1.9, S-05 : GIF réencodés)", async () => {
    ctx = buildApp();
    const res = await send(Buffer.concat([Buffer.from("GIF89a"), Buffer.alloc(16)]), "a.gif", "image/gif");
    expectApiError(res, 415, "UNSUPPORTED_MEDIA_TYPE");
    expect(res.body.error.message).toBe("Image illisible ou corrompue.");
    expect(readdirSync(ctx.uploadDir)).toEqual([]);
  });

  it.each([
    ["texte en fake.png", Buffer.from("ceci n'est pas une image, juste du texte"), "fake.png", "image/png"],
    ["HTML en fake.png", Buffer.from("<!doctype html><script>alert(1)</script>"), "fake.png", "image/png"],
    ["JPEG déclaré PNG", JPEG, "photo.png", "image/png"],
    ["PNG déclaré JPEG", PNG_1PX, "photo.jpg", "image/jpeg"],
    ["fichier vide", Buffer.alloc(0), "vide.png", "image/png"],
    ["RIFF non WebP", Buffer.concat([Buffer.from("RIFF"), Buffer.alloc(4), Buffer.from("WAVE"), Buffer.alloc(8)]), "x.webp", "image/webp"],
  ])("415 : %s, rien ne reste dans UPLOAD_DIR", async (_label, buf, filename, mime) => {
    ctx = buildApp();
    const before = readdirSync(ctx.uploadDir).length;
    const res = await send(buf, filename, mime);
    expectApiError(res, 415, "UNSUPPORTED_MEDIA_TYPE");
    expect(res.body.error.message).toBe(MSG);
    expect(readdirSync(ctx.uploadDir)).toHaveLength(before);
  });

  // v1.8.1 : vraies images décodables (sharp) — une signature valide mais indécodable est refusée (415).
  const real = (fmt: "png" | "jpeg" | "gif" | "webp" | "avif") =>
    sharp({ create: { width: 64, height: 48, channels: 3, background: { r: 30, g: 120, b: 200 } } }).toFormat(fmt).toBuffer();
  it.each([
    ["PNG", () => Promise.resolve(PNG_1PX), "a.png", "image/png"],
    ["JPEG", () => real("jpeg"), "a.jpg", "image/jpeg"],
    ["GIF", () => real("gif"), "a.gif", "image/gif"],
    ["WebP", () => real("webp"), "a.webp", "image/webp"],
    ["AVIF", () => real("avif"), "a.avif", "image/avif"],
  ] as const)("201 : vraie image %s acceptée", async (_label, make, filename, mime) => {
    ctx = buildApp();
    const res = await send(await make(), filename, mime);
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(res.body.mimeType).toBe(mime);
    // v1.8.1 : variantes <uuid>-w480/-w960/-w1600.webp en plus de l'original (sauf GIF).
    expect(readdirSync(ctx.uploadDir).filter((f) => !/-w(480|960|1600)\.webp$/.test(f))).toEqual([res.body.filename]);
  });

  it("GET /uploads/* : Cache-Control public, max-age=31536000, immutable", async () => {
    ctx = buildApp();
    const res = await send(PNG_1PX, "a.png", "image/png");
    expect(res.status).toBe(201);
    const served = await request(ctx.app).get(res.body.url);
    expect(served.status).toBe(200);
    const cc = String(served.headers["cache-control"]).split(",").map((s) => s.trim()).sort();
    expect(cc).toEqual(["immutable", "max-age=31536000", "public"]);
  });
});

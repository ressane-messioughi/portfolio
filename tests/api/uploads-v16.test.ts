import { readdirSync } from "node:fs";
import request from "supertest";
import { afterEach, describe, expect, it } from "vitest";
import { PNG_1PX, bearer, buildApp, expectApiError, login } from "./helpers.js";

/** API v1.6 §3 bis — uploads vidéo (mp4/webm) et PDF : kind, signatures, limites par famille, Range, PDF inline (Q13). */

let ctx: ReturnType<typeof buildApp>;
afterEach(() => ctx?.cleanup());

const pad = (head: Buffer, size: number) => Buffer.concat([head, Buffer.alloc(Math.max(0, size - head.length), 0x20)]);
/** MP4 : taille de boîte (4 octets) puis « ftyp » aux octets 4–7. */
const MP4 = (size = 1000) => pad(Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from("ftypisom"), Buffer.from([0, 0, 2, 0]), Buffer.from("isomiso2")]), size);
/** WebM : en-tête EBML 1A 45 DF A3. */
const WEBM = (size = 1000) => pad(Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42, 0x86, 0x81, 0x01]), size);
/** PDF : « %PDF- » aux octets 0–4. */
const PDF = (size = 600) => {
  const tail = Buffer.from("\n%%EOF");
  return Buffer.concat([pad(Buffer.from("%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\n"), size - tail.length), tail]);
};
const TEXT = Buffer.from("ceci n'est pas un fichier binaire\n".repeat(20));

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";

async function setup(env: Record<string, string> = {}) {
  ctx = buildApp({ env });
  return bearer(await login(ctx.app));
}
const upload = (auth: { Authorization: string }, buf: Buffer, filename: string, contentType: string) =>
  request(ctx.app).post("/api/uploads").set(auth).attach("file", buf, { filename, contentType });

describe("POST /api/uploads — vidéo et PDF (v1.6) : 201 + kind", () => {
  it.each([
    ["MP4", () => MP4(), "fond.mp4", "video/mp4", "video", "mp4"],
    ["WebM", () => WEBM(), "fond.webm", "video/webm", "video", "webm"],
    ["PDF", () => PDF(), "cv.pdf", "application/pdf", "pdf", "pdf"],
  ] as const)("%s accepté : kind, mimeType, nom UUID.ext, taille", async (_l, make, filename, mime, kind, ext) => {
    const auth = await setup();
    const buf = make();
    const res = await upload(auth, buf, filename, mime);
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(res.body.kind).toBe(kind);
    expect(res.body.mimeType).toBe(mime);
    expect(res.body.size).toBe(buf.length);
    expect(res.body.filename).toMatch(new RegExp(`^${UUID}\\.${ext}$`));
    expect(res.body.url).toBe(`/uploads/${res.body.filename}`);
  });

  it("image : kind = \"image\" (champ ajouté, autres champs inchangés)", async () => {
    const auth = await setup();
    const res = await upload(auth, PNG_1PX, "a.png", "image/png");
    expect(res.status).toBe(201);
    expect(res.body.kind).toBe("image");
    expect(Object.keys(res.body).sort()).toEqual(["filename", "kind", "mimeType", "size", "url", "variants"]); // v1.8.1 : variants
  });
});

describe("POST /api/uploads — signature incohérente → 415, fichier supprimé (v1.6)", () => {
  it.each([
    ["texte renommé .mp4", TEXT, "x.mp4", "video/mp4"],
    ["texte renommé .webm", TEXT, "x.webm", "video/webm"],
    ["texte renommé .pdf", TEXT, "x.pdf", "application/pdf"],
    ["WebM déclaré MP4", WEBM(), "x.mp4", "video/mp4"],
    ["MP4 déclaré WebM", MP4(), "x.webm", "video/webm"],
    ["PNG déclaré PDF", PNG_1PX, "x.pdf", "application/pdf"],
    ["PDF déclaré PNG", PDF(), "x.png", "image/png"],
    ["MP4 déclaré PNG", MP4(), "x.png", "image/png"],
  ])("%s", async (_l, buf, filename, mime) => {
    const auth = await setup();
    const res = await upload(auth, buf, filename, mime);
    expectApiError(res, 415, "UNSUPPORTED_MEDIA_TYPE");
    expect(readdirSync(ctx.uploadDir)).toHaveLength(0);
  });

  it.each([
    ["MIME vidéo non accepté (quicktime)", MP4(), "x.mov", "video/quicktime"],
    ["extension .mov avec MIME mp4", MP4(), "x.mov", "video/mp4"],
    ["extension .mp4 avec MIME pdf", MP4(), "x.mp4", "application/pdf"],
  ])("415 : %s", async (_l, buf, filename, mime) => {
    const auth = await setup();
    expectApiError(await upload(auth, buf, filename, mime), 415, "UNSUPPORTED_MEDIA_TYPE");
    expect(readdirSync(ctx.uploadDir)).toHaveLength(0);
  });

  it("401 sans jeton pour une vidéo, rien d'écrit", async () => {
    ctx = buildApp();
    const res = await request(ctx.app).post("/api/uploads").attach("file", MP4(), { filename: "v.mp4", contentType: "video/mp4" });
    expectApiError(res, 401, "UNAUTHORIZED");
    expect(readdirSync(ctx.uploadDir)).toHaveLength(0);
  });
});

describe("POST /api/uploads — limite de taille par famille (v1.6)", () => {
  it("UPLOAD_VIDEO_MAX_MB réduit : vidéo au-delà → 413 + fichier supprimé ; image de même taille → 201", async () => {
    const auth = await setup({ UPLOAD_VIDEO_MAX_MB: "0.01" }); // ≈ 10 Ko
    const big = 20 * 1024;
    const v = await upload(auth, MP4(big), "v.mp4", "video/mp4");
    expectApiError(v, 413, "PAYLOAD_TOO_LARGE");
    expect(readdirSync(ctx.uploadDir)).toHaveLength(0);
    const w = await upload(auth, WEBM(big), "v.webm", "video/webm");
    expectApiError(w, 413, "PAYLOAD_TOO_LARGE");
    expect(readdirSync(ctx.uploadDir)).toHaveLength(0);
    // L'image (limite UPLOAD_MAX_MB, 5 Mo par défaut) de même taille passe : la limite est bien par famille.
    const img = await upload(auth, Buffer.concat([PNG_1PX, Buffer.alloc(big)]), "i.png", "image/png");
    expect(img.status, JSON.stringify(img.body)).toBe(201);
    // Vidéo sous la limite : OK.
    expect((await upload(auth, MP4(5 * 1024), "ok.mp4", "video/mp4")).status).toBe(201);
  });

  it("image au-delà de UPLOAD_MAX_MB → 413 alors qu'une vidéo de même taille passe (limite vidéo par défaut 50 Mo)", async () => {
    const auth = await setup({ UPLOAD_MAX_MB: "0.01" });
    const big = 20 * 1024;
    expectApiError(await upload(auth, Buffer.concat([PNG_1PX, Buffer.alloc(big)]), "i.png", "image/png"), 413, "PAYLOAD_TOO_LARGE");
    expect(readdirSync(ctx.uploadDir)).toHaveLength(0);
    expect((await upload(auth, MP4(big), "v.mp4", "video/mp4")).status).toBe(201);
  });

  it("PDF : limite fixe 10 Mo (10 Mo pile → 201, 10 Mo + 1 → 413 + supprimé)", async () => {
    const auth = await setup();
    const tenMb = 10 * 1024 * 1024;
    const ok = await upload(auth, PDF(tenMb), "cv.pdf", "application/pdf");
    expect(ok.status, JSON.stringify(ok.body)).toBe(201);
    const before = readdirSync(ctx.uploadDir).length;
    const tooBig = await upload(auth, PDF(tenMb + 1), "cv2.pdf", "application/pdf");
    expectApiError(tooBig, 413, "PAYLOAD_TOO_LARGE");
    expect(readdirSync(ctx.uploadDir)).toHaveLength(before);
  });
});

describe("GET /uploads/* — Range, PDF inline, nosniff (v1.6)", () => {
  async function uploaded(buf: Buffer, filename: string, mime: string) {
    const auth = await setup();
    const res = await upload(auth, buf, filename, mime);
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    return res.body.url as string;
  }

  it("sans Range : 200, Accept-Ranges: bytes, Content-Type vidéo, nosniff", async () => {
    const url = await uploaded(MP4(1000), "v.mp4", "video/mp4");
    const res = await request(ctx.app).get(url).buffer(true);
    expect(res.status).toBe(200);
    expect(res.headers["accept-ranges"]).toBe("bytes");
    expect(res.headers["content-type"]).toMatch(/^video\/mp4/);
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
    expect(res.headers.etag ?? res.headers["last-modified"]).toBeDefined();
  });

  it("Range valide : 206 + Content-Range + octets exacts", async () => {
    const buf = MP4(1000);
    const url = await uploaded(buf, "v.mp4", "video/mp4");
    const res = await request(ctx.app).get(url).set("Range", "bytes=100-199").buffer(true).parse((r, cb) => {
      const chunks: Buffer[] = [];
      r.on("data", (c: Buffer) => chunks.push(c));
      r.on("end", () => cb(null, Buffer.concat(chunks)));
    });
    expect(res.status).toBe(206);
    expect(res.headers["content-range"]).toBe("bytes 100-199/1000");
    expect(Number(res.headers["content-length"])).toBe(100);
    expect(Buffer.compare(res.body as Buffer, buf.subarray(100, 200))).toBe(0);
  });

  it("Range ouvert (bytes=900-) : 206 jusqu'à la fin", async () => {
    const url = await uploaded(WEBM(1000), "v.webm", "video/webm");
    const res = await request(ctx.app).get(url).set("Range", "bytes=900-");
    expect(res.status).toBe(206);
    expect(res.headers["content-range"]).toBe("bytes 900-999/1000");
  });

  it("Range hors limites : 416 (Content-Range: bytes */taille)", async () => {
    const url = await uploaded(MP4(1000), "v.mp4", "video/mp4");
    const res = await request(ctx.app).get(url).set("Range", "bytes=5000-6000");
    expect(res.status).toBe(416);
    expect(res.headers["content-range"]).toBe("bytes */1000");
  });

  it("PDF : application/pdf, Content-Disposition inline, nosniff, Range supporté", async () => {
    const url = await uploaded(PDF(2000), "cv.pdf", "application/pdf");
    const res = await request(ctx.app).get(url);
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toMatch(/^application\/pdf/);
    expect(String(res.headers["content-disposition"])).toMatch(/^inline/);
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
    expect(res.headers["accept-ranges"]).toBe("bytes");
    const part = await request(ctx.app).get(url).set("Range", "bytes=0-4");
    expect(part.status).toBe(206);
    expect(part.headers["content-range"]).toBe("bytes 0-4/2000");
  });

  it("image : toujours Cache-Control immutable + nosniff (non-régression)", async () => {
    const url = await uploaded(PNG_1PX, "a.png", "image/png");
    const res = await request(ctx.app).get(url);
    expect(res.headers["cache-control"]).toMatch(/immutable/);
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
  });
});

describe("CSP v1.6 : media-src et frame-src", () => {
  it("media-src 'self' https: ; frame-src 'self'", async () => {
    ctx = buildApp();
    const csp = String((await request(ctx.app).get("/api/health")).headers["content-security-policy"] ?? "");
    const directive = (name: string) =>
      csp
        .split(";")
        .map((d) => d.trim())
        .find((d) => d.startsWith(`${name} `))
        ?.split(/\s+/)
        .slice(1) ?? [];
    expect(directive("media-src")).toEqual(expect.arrayContaining(["'self'", "https:"]));
    expect(directive("frame-src")).toEqual(expect.arrayContaining(["'self'"]));
    expect(directive("frame-src")).not.toContain("*");
  });
});

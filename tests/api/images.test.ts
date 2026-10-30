import { execFile } from "node:child_process";
import { copyFileSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import sharp from "sharp";
import request from "supertest";
import { afterEach, describe, expect, it } from "vitest";
import { baseEnv } from "./env.js";
import { bearer, buildApp, detailPaths, expectApiError, login } from "./helpers.js";

/** API v1.8.1 §3 bis — variantes d'images WebP 480/960/1600 (Q26). */

const WIDTHS = [480, 960, 1600] as const;
const root = fileURLToPath(new URL("../..", import.meta.url));
let ctx: ReturnType<typeof buildApp>;
afterEach(() => ctx?.cleanup());

async function setup() {
  ctx = buildApp();
  return bearer(await login(ctx.app));
}
const upload = (auth: { Authorization: string }, buf: Buffer, filename: string, contentType: string) =>
  request(ctx.app).post("/api/uploads").set(auth).attach("file", buf, { filename, contentType });

const solid = (w: number, h: number) => sharp({ create: { width: w, height: h, channels: 3, background: { r: 200, g: 60, b: 40 } } });
const fileOf = (url: string) => path.join(ctx.uploadDir, url.replace(/^\/uploads\//, ""));

async function expectVariants(variants: Record<string, string>, originalWidth: number) {
  expect(Object.keys(variants).sort()).toEqual(["w1600", "w480", "w960"]);
  for (const w of WIDTHS) {
    const url = variants[`w${w}`];
    expect(url).toMatch(/^\/uploads\/[0-9a-f-]{36}-w\d+\.webp$/);
    const meta = await sharp(readFileSync(fileOf(url))).metadata();
    expect(meta.format, url).toBe("webp");
    expect(meta.width, `${url} : largeur`).toBe(Math.min(w, originalWidth)); // jamais agrandie
  }
}

describe("POST /api/uploads — variantes WebP", () => {
  it.each([
    ["PNG", "png", "image/png"],
    ["JPEG", "jpg", "image/jpeg"],
    ["WebP", "webp", "image/webp"],
  ] as const)("%s 2000×1000 → variants w480/w960/w1600 en WebP aux bonnes largeurs", async (_l, ext, mime) => {
    const auth = await setup();
    const fmt = ext === "jpg" ? "jpeg" : ext;
    const buf = await solid(2000, 1000).toFormat(fmt).toBuffer();
    const res = await upload(auth, buf, `img.${ext}`, mime);
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(res.body.kind).toBe("image");
    await expectVariants(res.body.variants, 2000);
    // Hauteur proportionnelle.
    expect((await sharp(readFileSync(fileOf(res.body.variants.w480))).metadata()).height).toBe(240);
  });

  it("image étroite (300 px) : aucune variante agrandie (toutes à 300 px)", async () => {
    const auth = await setup();
    const res = await upload(auth, await solid(300, 200).png().toBuffer(), "petit.png", "image/png");
    expect(res.status).toBe(201);
    await expectVariants(res.body.variants, 300);
  });

  it("EXIF : GPS et métadonnées retirés de l'original et des variantes ; orientation appliquée (6 → portrait)", async () => {
    const auth = await setup();
    const buf = await solid(400, 200)
      .jpeg()
      .withMetadata({ orientation: 6 })
      .withExif({
        IFD0: { Make: "Espion", Model: "Cam-9000" },
        IFD3: { GPSLatitudeRef: "N", GPSLatitude: "45/1 45/1 0/1", GPSLongitudeRef: "E", GPSLongitude: "4/1 50/1 0/1" },
      })
      .toBuffer();
    const before = await sharp(buf).metadata();
    expect(before.orientation, "fixture : orientation EXIF présente").toBe(6);
    expect(before.exif, "fixture : EXIF présent").toBeTruthy();
    // Pointeur IFD GPS (tag 0x8825) présent dans l'EXIF de la fixture.
    const hasGps = (exif?: Buffer) => !!exif && (exif.includes(Buffer.from([0x88, 0x25])) || exif.includes(Buffer.from([0x25, 0x88])));
    expect(hasGps(before.exif), "fixture : GPS présent").toBe(true);

    const res = await upload(auth, buf, "photo.jpg", "image/jpeg");
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    const orig = readFileSync(fileOf(res.body.url));
    const meta = await sharp(orig).metadata();
    expect(meta.orientation ?? 1).toBe(1);
    expect([meta.width, meta.height], "orientation appliquée : 400×200 + rotation 90° → 200×400").toEqual([200, 400]);
    expect(meta.exif, "aucun EXIF dans l'original réécrit").toBeUndefined();
    for (const file of [orig, ...WIDTHS.map((w) => readFileSync(fileOf(res.body.variants[`w${w}`])))]) {
      const text = file.toString("latin1");
      expect(text).not.toContain("Espion");
      expect((await sharp(file).metadata()).exif).toBeUndefined();
    }
    expect((await sharp(readFileSync(fileOf(res.body.variants.w480))).metadata()).width).toBe(200);
  });

  it("GIF → variants: null, aucun fichier -w*.webp ; vidéo/PDF → variants: null", async () => {
    const auth = await setup();
    const gif = await solid(800, 400).gif().toBuffer();
    const res = await upload(auth, gif, "anim.gif", "image/gif");
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(res.body.variants).toBeNull();
    expect(readdirSync(ctx.uploadDir).filter((f) => f.endsWith(".webp"))).toEqual([]);
    const pdf = await upload(auth, Buffer.from("%PDF-1.4\n%%EOF\n" + " ".repeat(200)), "a.pdf", "application/pdf");
    expect(pdf.status).toBe(201);
    expect(pdf.body.variants).toBeNull();
  });

  it("> 40 mégapixels → 400 path file, fichier supprimé ; 40 MP pile acceptés", async () => {
    const auth = await setup();
    const big = await solid(8000, 5001).png({ compressionLevel: 9 }).toBuffer(); // 40,008 MP
    const res = await upload(auth, big, "geant.png", "image/png");
    expectApiError(res, 400, "VALIDATION_ERROR");
    expect(detailPaths(res)).toContain("file");
    expect(readdirSync(ctx.uploadDir)).toEqual([]);
    const ok = await upload(auth, await solid(8000, 5000).png({ compressionLevel: 9 }).toBuffer(), "limite.png", "image/png");
    expect(ok.status, JSON.stringify(ok.body)).toBe(201);
  }, 60_000);

  it("variantes servies avec Cache-Control immutable 1 an et type image/webp", async () => {
    const auth = await setup();
    const res = await upload(auth, await solid(1000, 500).png().toBuffer(), "c.png", "image/png");
    const v = await request(ctx.app).get(res.body.variants.w480);
    expect(v.status).toBe(200);
    expect(String(v.headers["content-type"])).toMatch(/^image\/webp/);
    expect(String(v.headers["cache-control"])).toMatch(/max-age=31536000/);
    expect(String(v.headers["cache-control"])).toMatch(/immutable/);
  });
});

describe("imageVariants dans les objets exposés", () => {
  it("projet, settings, vidéo, piste : clés = URL /uploads avec variantes ; /assets, https et GIF absents ; {} sinon", async () => {
    const auth = await setup();
    const png = (await upload(auth, await solid(1200, 600).png().toBuffer(), "p.png", "image/png")).body;
    const png2 = (await upload(auth, await solid(1200, 600).png().toBuffer(), "p2.png", "image/png")).body;
    const gif = (await upload(auth, await solid(100, 100).gif().toBuffer(), "g.gif", "image/gif")).body;

    const proj = await request(ctx.app).post("/api/projects").set(auth).send({ title: "Variantes", slug: "variantes", coverImage: png.url, gallery: [png2.url, gif.url, "/assets/x.png", "https://cdn.example.com/y.jpg"] });
    expect(proj.status, JSON.stringify(proj.body)).toBe(201);
    expect(Object.keys(proj.body.imageVariants).sort()).toEqual([png.url, png2.url].sort());
    expect(proj.body.imageVariants[png.url]).toEqual(png.variants);
    const listed = (await request(ctx.app).get("/api/projects").set(auth)).body.items.find((p: { slug: string }) => p.slug === "variantes");
    expect(listed.imageVariants[png.url]).toEqual(png.variants);
    const plain = await request(ctx.app).post("/api/projects").set(auth).send({ title: "Sans image", slug: "sans-image" });
    expect(plain.body.imageVariants).toEqual({});

    const s = await request(ctx.app).patch("/api/settings").set(auth).send({ avatarUrl: png.url, photoWidget: { imageUrl: "/assets/photo.png" } });
    expect(s.status, JSON.stringify(s.body)).toBe(200);
    expect(Object.keys(s.body.imageVariants)).toEqual([png.url]);
    expect((await request(ctx.app).get("/api/settings")).body.imageVariants[png.url]).toEqual(png.variants);

    const v = await request(ctx.app).post("/api/videos").set(auth).send({ title: "V", url: "/uploads/v.mp4", posterUrl: png2.url });
    expect(v.status, JSON.stringify(v.body)).toBe(201);
    expect(Object.keys(v.body.imageVariants)).toEqual([png2.url]);
    const t = await request(ctx.app).post("/api/tracks").set(auth).send({ title: "T", artist: "A", url: "/uploads/a.mp3", coverUrl: "/assets/cover.png" });
    expect(t.status, JSON.stringify(t.body)).toBe(201);
    expect(t.body.imageVariants).toEqual({});
  });
});

describe("images:backfill", () => {
  it("génère les variantes manquantes, n'altère pas les originaux, 2e passage sans effet", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "portfolio-backfill-"));
    try {
      const png = await solid(1700, 850).png().toBuffer();
      const names = ["11111111-1111-4111-8111-111111111111.png", "22222222-2222-4222-8222-222222222222.jpg"];
      await sharp(png).toFile(path.join(dir, names[0]));
      await sharp(png).jpeg().toFile(path.join(dir, names[1]));
      await sharp(png).gif().toFile(path.join(dir, "33333333-3333-4333-8333-333333333333.gif"));
      copyFileSync(path.join(dir, names[0]), path.join(dir, "ref.bin")); // témoin pour comparer l'original
      const before = Object.fromEntries(names.map((n) => [n, { size: statSync(path.join(dir, n)).size, bytes: readFileSync(path.join(dir, n)) }]));

      const run = () =>
        promisify(execFile)("npm", ["run", "images:backfill", "-w", "server"], {
          cwd: root,
          env: { ...process.env, ...baseEnv({ UPLOAD_DIR: dir }), UPLOAD_DIR: dir },
          timeout: 60_000,
        });
      await run();
      const webps = readdirSync(dir).filter((f) => f.endsWith(".webp")).sort();
      expect(webps).toHaveLength(6); // 2 images × 3 largeurs, rien pour le GIF
      for (const n of names) {
        const id = n.replace(/\.\w+$/, "");
        for (const w of WIDTHS) {
          const meta = await sharp(path.join(dir, `${id}-w${w}.webp`)).metadata();
          expect(meta.width).toBe(Math.min(w, 1700));
        }
        expect(readFileSync(path.join(dir, n)).equals(before[n].bytes), `original ${n} modifié`).toBe(true);
      }
      const mtimes = webps.map((f) => statSync(path.join(dir, f)).mtimeMs);
      await run();
      expect(readdirSync(dir).filter((f) => f.endsWith(".webp")).sort()).toEqual(webps);
      expect(webps.map((f) => statSync(path.join(dir, f)).mtimeMs), "2e passage : variantes réécrites").toEqual(mtimes);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 120_000);
});

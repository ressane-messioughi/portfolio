import { readdirSync } from "node:fs";
import request from "supertest";
import { afterEach, describe, expect, it } from "vitest";
import { PNG_1PX, bearer, buildApp, expectApiError, login } from "./helpers.js";

/** API v1.7.1 §3 bis — uploads audio : kind "audio", signatures, UPLOAD_AUDIO_MAX_MB (Q21). */

let ctx: ReturnType<typeof buildApp>;
afterEach(() => ctx?.cleanup());

const pad = (head: Buffer, size: number) => Buffer.concat([head, Buffer.alloc(Math.max(0, size - head.length), 0)]);
const MP3_ID3 = (n = 1000) => pad(Buffer.concat([Buffer.from("ID3"), Buffer.from([4, 0, 0, 0, 0, 0, 0])]), n);
const MP3_FRAME = (n = 1000) => pad(Buffer.from([0xff, 0xfb, 0x90, 0x64]), n);
const M4A = (n = 1000) => pad(Buffer.concat([Buffer.from([0, 0, 0, 0x20]), Buffer.from("ftypM4A "), Buffer.from([0, 0, 0, 0])]), n);
const AAC = (n = 1000) => pad(Buffer.from([0xff, 0xf1, 0x50, 0x80]), n);
const OGG = (n = 1000) => pad(Buffer.concat([Buffer.from("OggS"), Buffer.from([0, 2])]), n);
const WAV = (n = 1000) => {
  const b = pad(Buffer.concat([Buffer.from("RIFF"), Buffer.from([0, 0, 0, 0]), Buffer.from("WAVEfmt ")]), n);
  b.writeUInt32LE(n - 8, 4);
  return b;
};
const FLAC = (n = 1000) => pad(Buffer.from("fLaC\0\0\0\x22"), n);
const TEXT = Buffer.from("ceci n'est pas un fichier audio\n".repeat(30));
const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";

async function setup(env: Record<string, string> = {}) {
  ctx = buildApp({ env });
  return bearer(await login(ctx.app));
}
const upload = (auth: { Authorization: string }, buf: Buffer, filename: string, contentType: string) =>
  request(ctx.app).post("/api/uploads").set(auth).attach("file", buf, { filename, contentType });

describe("POST /api/uploads — audio accepté (kind \"audio\")", () => {
  it.each([
    ["MP3 (ID3)", MP3_ID3, "a.mp3", "audio/mpeg", "mp3"],
    ["MP3 (trame FF FB)", MP3_FRAME, "b.mp3", "audio/mpeg", "mp3"],
    ["M4A", M4A, "c.m4a", "audio/mp4", "m4a"],
    ["M4A (audio/x-m4a)", M4A, "c2.m4a", "audio/x-m4a", "m4a"],
    ["AAC ADTS", AAC, "d.aac", "audio/aac", "aac"],
    ["OGG", OGG, "e.ogg", "audio/ogg", "ogg"],
    ["OGA", OGG, "e2.oga", "audio/ogg", "oga"],
    ["WAV", WAV, "f.wav", "audio/wav", "wav"],
    ["WAV (audio/x-wav)", WAV, "f2.wav", "audio/x-wav", "wav"],
    ["FLAC", FLAC, "g.flac", "audio/flac", "flac"],
  ] as const)("%s → 201, kind audio, nom UUID.ext", async (_l, make, filename, mime, ext) => {
    const auth = await setup();
    const buf = make();
    const res = await upload(auth, buf, filename, mime);
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(res.body.kind).toBe("audio");
    expect(res.body.size).toBe(buf.length);
    expect(res.body.filename).toMatch(new RegExp(`^${UUID}\\.${ext}$`));
    expect(res.body.url).toBe(`/uploads/${res.body.filename}`);
  });

  it("lecture avec Range : 206 + Content-Range sur un MP3 importé", async () => {
    const auth = await setup();
    const url = (await upload(auth, MP3_ID3(4000), "a.mp3", "audio/mpeg")).body.url;
    const res = await request(ctx.app).get(url).set("Range", "bytes=0-99").buffer(true);
    expect(res.status).toBe(206);
    expect(res.headers["content-range"]).toBe("bytes 0-99/4000");
    expect(String(res.headers["content-type"])).toMatch(/^audio\//);
  });
});

describe("POST /api/uploads — audio refusé → 415, fichier supprimé", () => {
  it.each([
    ["texte renommé .mp3", TEXT, "x.mp3", "audio/mpeg"],
    ["texte renommé .wav", TEXT, "x.wav", "audio/wav"],
    ["texte renommé .flac", TEXT, "x.flac", "audio/flac"],
    ["texte renommé .ogg", TEXT, "x.ogg", "audio/ogg"],
    ["OGG déclaré MP3", OGG(), "x.mp3", "audio/mpeg"],
    ["FLAC déclaré WAV", FLAC(), "x.wav", "audio/wav"],
    ["RIFF non WAVE (AVI)", pad(Buffer.concat([Buffer.from("RIFF"), Buffer.from([0, 0, 0, 0]), Buffer.from("AVI ")]), 1000), "x.wav", "audio/wav"],
    ["PNG déclaré MP3", PNG_1PX, "x.mp3", "audio/mpeg"],
    ["MP3 déclaré PNG", MP3_ID3(), "x.png", "image/png"],
    ["MIME audio non accepté (midi)", Buffer.from("MThd\0\0\0\x06"), "x.mid", "audio/midi"],
    ["extension .mp3 avec MIME ogg", OGG(), "x.mp3", "audio/ogg"],
  ])("%s", async (_l, buf, filename, mime) => {
    const auth = await setup();
    expectApiError(await upload(auth, buf, filename, mime), 415, "UNSUPPORTED_MEDIA_TYPE");
    expect(readdirSync(ctx.uploadDir)).toHaveLength(0);
  });
});

describe("POST /api/uploads — UPLOAD_AUDIO_MAX_MB", () => {
  it("limite réduite : audio au-delà → 413 + supprimé ; image de même taille → 201 ; audio sous la limite → 201", async () => {
    const auth = await setup({ UPLOAD_AUDIO_MAX_MB: "0.01" });
    const big = 20 * 1024;
    expectApiError(await upload(auth, MP3_ID3(big), "a.mp3", "audio/mpeg"), 413, "PAYLOAD_TOO_LARGE");
    expect(readdirSync(ctx.uploadDir)).toHaveLength(0);
    expectApiError(await upload(auth, WAV(big), "a.wav", "audio/wav"), 413, "PAYLOAD_TOO_LARGE");
    expect(readdirSync(ctx.uploadDir)).toHaveLength(0);
    expect((await upload(auth, Buffer.concat([PNG_1PX, Buffer.alloc(big)]), "i.png", "image/png")).status).toBe(201);
    expect((await upload(auth, MP3_ID3(5 * 1024), "ok.mp3", "audio/mpeg")).status).toBe(201);
  });

  it("défaut 20 Mo : 20 Mo pile → 201 ; 20 Mo + 1 → 413", async () => {
    const auth = await setup();
    const mb20 = 20 * 1024 * 1024;
    expect((await upload(auth, MP3_ID3(mb20), "a.mp3", "audio/mpeg")).status).toBe(201);
    const n = readdirSync(ctx.uploadDir).length;
    expectApiError(await upload(auth, MP3_ID3(mb20 + 1), "b.mp3", "audio/mpeg"), 413, "PAYLOAD_TOO_LARGE");
    expect(readdirSync(ctx.uploadDir)).toHaveLength(n);
  });

  it("401 sans jeton, rien d'écrit", async () => {
    ctx = buildApp();
    expectApiError(await request(ctx.app).post("/api/uploads").attach("file", MP3_ID3(), { filename: "a.mp3", contentType: "audio/mpeg" }), 401, "UNAUTHORIZED");
    expect(readdirSync(ctx.uploadDir)).toHaveLength(0);
  });
});

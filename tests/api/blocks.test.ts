import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { bearer, buildApp, detailPaths, expectApiError, login } from "./helpers.js";

/**
 * Q46 (blocs) — API v1.12 §6 quindecies « Modèle de blocs partagé » : JSON strict validé par zod, jamais de HTML.
 * Testé via POST /api/pages (porteur le plus simple) et via le blog (`format: "blocks"`).
 * Types/clés inconnus, URL (`javascript:`, `data:`, `http:`, `//`), MediaUrl externe, plafonds (300 blocs, path "blocks"),
 * columns imbriquées, ids dupliqués, bornes des champs.
 */

let ctx: ReturnType<typeof buildApp>;
let auth: { Authorization: string };
beforeEach(async () => {
  ctx = buildApp();
  auth = bearer(await login(ctx.app));
});
afterEach(() => ctx?.cleanup());

let n = 0;
const page = (blocks: unknown, extra: Record<string, unknown> = {}) =>
  request(ctx.app).post("/api/pages").set(auth).send({ slug: `p-${++n}`, title: "Page", blocks, status: "published", ...extra });
const p = (id: string, text = "Bonjour", extra: Record<string, unknown> = {}) => ({ id, type: "paragraph", content: [{ text }], ...extra });
const linkP = (href: string) => ({ id: "l", type: "paragraph", content: [{ text: "lien", marks: [{ type: "link", href }] }] });
const cta = (href: string) => ({ id: "c", type: "cta", label: "Accéder au site", href, style: "primary", newTab: true });
const img = (url: string) => ({ id: "i", type: "image", url, alt: "Texte alt", caption: null });

/** Un bloc de chaque type, avec les options communes : doit être accepté et relu à l'identique. */
const ALL: unknown[] = [
  { id: "h", type: "heading", level: 2, content: [{ text: "Titre" }], align: "center", width: "wide", background: { kind: "color", color: "accent" } },
  { id: "p1", type: "paragraph", content: [{ text: "Gras ", marks: [{ type: "bold" }, { type: "italic" }] }, { text: "lien", marks: [{ type: "link", href: "https://exemple.org/a?b=1" }] }] },
  { id: "li", type: "list", ordered: true, items: [[{ text: "un" }], [{ text: "deux", marks: [{ type: "code" }] }]] },
  { id: "q", type: "quote", content: [{ text: "Citation" }], cite: "Quelqu'un" },
  { id: "code", type: "code", language: "ts", code: "const a = '<script>alert(1)</script>';" },
  { id: "img", type: "image", url: "/uploads/photo.png", alt: "", caption: "Légende" },
  { id: "gal", type: "gallery", layout: "masonry", columns: 3, images: [{ url: "/uploads/a.png", alt: "A", caption: null }, { url: "/assets/b.jpg", alt: "B", caption: "b" }] },
  { id: "vy", type: "video", source: { kind: "youtube", videoId: "dQw4w9WgXcQ" }, caption: null },
  { id: "vu", type: "video", source: { kind: "upload", url: "/uploads/v.mp4", posterUrl: null }, caption: "Démo" },
  { id: "d", type: "divider", style: "dots" },
  { id: "s", type: "spacer", size: "lg", background: { kind: "image", url: "/uploads/fond.jpg", dim: 0.4 } },
  { id: "col", type: "columns", ratio: "1-2", columns: [[p("c1")], [p("c2"), { id: "c3", type: "cta", label: "Voir", href: "#/projets", style: "secondary", newTab: false }]] },
  { id: "c", type: "cta", label: "Écrire", href: "mailto:contact@exemple.org", style: "primary", newTab: false },
  { id: "c-int", type: "cta", label: "Blog", href: "/blog/article", style: "primary", newTab: false },
];

describe("Block[] — acceptés", () => {
  it("un bloc de chaque type (options communes comprises) → 201, relu à l'identique ; le code reste du texte brut", async () => {
    const r = await page(ALL);
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    expect(r.body.blocks).toEqual(ALL);
    const got = await request(ctx.app).get(`/api/pages/${r.body.slug}`);
    expect(got.status).toBe(200);
    expect(got.body.blocks).toEqual(ALL);
    expect(JSON.stringify(got.body.blocks)).toContain("<script>alert(1)</script>"); // stocké tel quel en texte, jamais interprété (rendu React)
  });

  it.each(["https://exemple.org", "mailto:a@b.fr", "/projets", "#/blog/mon-article"])("href %s accepté (link et cta)", async (href) => {
    expect((await page([linkP(href)])).status).toBe(201);
    expect((await page([cta(href)])).status).toBe(201);
  });

  it("300 blocs au total (colonnes comprises) → 201", async () => {
    const blocks = [{ id: "col", type: "columns", ratio: "1-1", columns: [[p("a")], [p("b")]] }, ...Array.from({ length: 297 }, (_, i) => p(`b${i}`))];
    const r = await page(blocks);
    expect(r.status, JSON.stringify(r.body).slice(0, 300)).toBe(201);
  });
});

describe("Block[] — refusés (400)", () => {
  const bad: Array<[string, unknown[]]> = [
    ["type inconnu", [{ id: "x", type: "html", html: "<b>x</b>" }]],
    ["clé inconnue sur un bloc", [{ ...p("x"), html: "<b>x</b>" }]],
    ["clé inconnue sur un Inline", [{ id: "x", type: "paragraph", content: [{ text: "a", html: "<i>" }] }]],
    ["mark inconnue", [{ id: "x", type: "paragraph", content: [{ text: "a", marks: [{ type: "script" }] }] }]],
    ["marks en double", [{ id: "x", type: "paragraph", content: [{ text: "a", marks: [{ type: "bold" }, { type: "bold" }] }] }]],
    ["href javascript:", [linkP("javascript:alert(1)")]],
    ["href JavaScript: (casse)", [linkP("JavaScript:alert(1)")]],
    ["href data:", [linkP("data:text/html,<script>alert(1)</script>")]],
    ["href http:", [linkP("http://exemple.org")]],
    ["href //", [linkP("//evil.example/x")]],
    ["cta javascript:", [cta("javascript:alert(1)")]],
    ["cta http:", [cta("http://exemple.org")]],
    ["cta label vide", [{ ...cta("https://a.fr"), label: "" }]],
    ["image URL externe", [img("https://exemple.org/a.png")]],
    ["image URL //", [img("//exemple.org/a.png")]],
    ["image data:", [img("data:image/png;base64,AAAA")]],
    ["image hors /uploads ou /assets", [img("/api/settings")]],
    ["galerie : image externe", [{ id: "g", type: "gallery", layout: "grid", columns: 2, images: [{ url: "https://x.fr/a.png", alt: "", caption: null }] }]],
    ["galerie vide", [{ id: "g", type: "gallery", layout: "grid", columns: 2, images: [] }]],
    ["galerie columns 5", [{ id: "g", type: "gallery", layout: "grid", columns: 5, images: [{ url: "/uploads/a.png", alt: "", caption: null }] }]],
    ["fond image externe", [{ ...p("x"), background: { kind: "image", url: "https://x.fr/f.jpg", dim: 0.2 } }]],
    ["fond dim > 0.8", [{ ...p("x"), background: { kind: "image", url: "/uploads/f.jpg", dim: 0.9 } }]],
    ["vidéo upload externe", [{ id: "v", type: "video", source: { kind: "upload", url: "https://x.fr/v.mp4", posterUrl: null }, caption: null }]],
    ["vidéo YouTube : URL au lieu d'un id", [{ id: "v", type: "video", source: { kind: "youtube", videoId: "https://youtu.be/dQw4w9WgXcQ" }, caption: null }]],
    ["vidéo YouTube : id de 10 caractères", [{ id: "v", type: "video", source: { kind: "youtube", videoId: "dQw4w9WgXc" }, caption: null }]],
    ["heading level 1", [{ id: "h", type: "heading", level: 1, content: [{ text: "T" }] }]],
    ["code language invalide", [{ id: "c", type: "code", language: "<script>", code: "x" }]],
    ["code > 20000", [{ id: "c", type: "code", language: null, code: "x".repeat(20_001) }]],
    ["Inline text > 5000", [p("x", "a".repeat(5001))]],
    ["align inconnu", [{ ...p("x"), align: "justify" }]],
    ["width inconnue", [{ ...p("x"), width: "huge" }]],
    ["id invalide (majuscules)", [p("Bloc-1")]],
    ["id > 40", [p("a".repeat(41))]],
    ["ids dupliqués", [p("a"), p("a")]],
    ["ids dupliqués entre colonne et racine", [p("a"), { id: "col", type: "columns", ratio: "1-1", columns: [[p("a")], [p("b")]] }]],
    // Avis S4 (R-53, R-54, R-57)
    ["href /\\evil (antislash)", [linkP("/\\evil.example")]],
    ["href avec tabulation", [linkP("https://exemple.org/\ta")]],
    ["href avec saut de ligne", [linkP("https://exemple.org/\na")]],
    ["href avec espace", [linkP("https://exemple.org/a b")]],
    ["href avec U+0000", [linkP("https://exemple.org/\u0000a")]],
    ["href avec U+007F", [linkP("https://exemple.org/\u007fa")]],
    ["href avec bidi U+202E", [linkP("https://exemple.org/\u202Eabc")]],
    ["href avec bidi U+2066", [linkP("/projets\u2066")]],
    ["href avec bidi U+200F", [cta("https://exemple.org/\u200Fa")]],
    ["MediaUrl avec ..", [img("/uploads/../server/.env")]],
    ["MediaUrl avec %", [img("/uploads/a%2e%2e/b.png")]],
    ["MediaUrl avec guillemet", [img('/uploads/a".png')]],
    ["MediaUrl avec parenthèse", [img("/uploads/a).png")]],
    ["MediaUrl avec espace", [img("/uploads/a b.png")]],
    ["MediaUrl /uploads seul", [img("/uploads/")]],
    ["fond : MediaUrl avec parenthèse (injection CSS)", [{ ...p("x"), background: { kind: "image", url: "/uploads/a.png);background:url(https://evil.example/x", dim: 0.2 } }]],
    ["clé inconnue au niveau le plus profond (mark link dans une colonne)", [{ id: "c1", type: "columns", ratio: "1-1", columns: [[{ id: "x", type: "paragraph", content: [{ text: "a", marks: [{ type: "link", href: "https://a.fr", onclick: "x" }] }] }], [p("y")]] }]],
    ["clé inconnue dans une image de galerie", [{ id: "g", type: "gallery", layout: "grid", columns: 2, images: [{ url: "/uploads/a.png", alt: "", caption: null, srcset: "x" }] }]],
    ["clé inconnue dans source vidéo", [{ id: "v", type: "video", source: { kind: "youtube", videoId: "dQw4w9WgXcQ", url: "https://youtube.com" }, caption: null }]],
    ["clé inconnue dans un fond", [{ ...p("x"), background: { kind: "color", color: "gray", css: "x" } }]],
    ["columns dans columns", [{ id: "c1", type: "columns", ratio: "1-1", columns: [[{ id: "c2", type: "columns", ratio: "1-1", columns: [[p("x")], [p("y")]] }], [p("z")]] }]],
    ["nombre de colonnes ≠ ratio", [{ id: "c1", type: "columns", ratio: "1-1-1", columns: [[p("x")], [p("y")]] }]],
  ];
  it.each(bad)("%s", async (_label, blocks) => {
    const r = await page(blocks);
    expectApiError(r, 400, "VALIDATION_ERROR");
  });

  it("301 blocs (colonnes comprises) → 400 path \"blocks\"", async () => {
    const blocks = [{ id: "col", type: "columns", ratio: "1-1", columns: [[p("a")], [p("b")]] }, ...Array.from({ length: 298 }, (_, i) => p(`b${i}`))];
    const r = await page(blocks);
    expectApiError(r, 400, "VALIDATION_ERROR");
    expect(detailPaths(r)).toContain("blocks");
  });

  it("301 médias référencés → 400 path \"blocks\"", async () => {
    const images = (k: number) => Array.from({ length: 60 }, (_, i) => ({ url: `/uploads/m${k}-${i}.png`, alt: "", caption: null }));
    const blocks = [...Array.from({ length: 5 }, (_, k) => ({ id: `g${k}`, type: "gallery", layout: "grid", columns: 2, images: images(k) })), img("/uploads/extra.png")];
    const r = await page(blocks);
    expectApiError(r, 400, "VALIDATION_ERROR");
    expect(detailPaths(r)).toContain("blocks");
  });

  it("médias comptés : posterUrl et fonds inclus dans les 300 (R-57)", async () => {
    const images = (k: number) => Array.from({ length: 60 }, (_, i) => ({ url: `/uploads/m${k}-${i}.png`, alt: "", caption: null }));
    const galleries = Array.from({ length: 5 }, (_, k) => ({ id: `g${k}`, type: "gallery", layout: "grid", columns: 2, images: images(k) })); // 300 médias
    const withPoster = await page([...galleries.slice(0, 4), { id: "g4", type: "gallery", layout: "grid", columns: 2, images: images(4).slice(0, 59) }, { id: "v", type: "video", source: { kind: "upload", url: "/uploads/v.mp4", posterUrl: "/uploads/poster.jpg" }, caption: null }]);
    expectApiError(withPoster, 400, "VALIDATION_ERROR"); // 299 + vidéo + poster = 301
    expect(detailPaths(withPoster)).toContain("blocks");
    const withBg = await page([...galleries.slice(0, 4), { id: "g4", type: "gallery", layout: "grid", columns: 2, images: images(4).slice(0, 59) }, { ...p("bg"), background: { kind: "image", url: "/uploads/fond.jpg", dim: 0.3 } }, { ...p("bg2"), background: { kind: "image", url: "/uploads/fond2.jpg", dim: 0.3 } }]);
    expectApiError(withBg, 400, "VALIDATION_ERROR"); // 299 + 2 fonds = 301
    const exact = await page([...galleries.slice(0, 4), { id: "g4", type: "gallery", layout: "grid", columns: 2, images: images(4).slice(0, 59) }, { ...p("bg"), background: { kind: "image", url: "/uploads/fond.jpg", dim: 0.3 } }]);
    expect(exact.status, "300 médias exactement").toBe(201);
    const withCover = await page([...galleries], { coverImage: "/uploads/couv.png" });
    expectApiError(withCover, 400, "VALIDATION_ERROR"); // 300 + coverImage
  });

  it("JSON sérialisé > 512 Ko → 400 path \"blocks\" (ou 413 si la limite du corps est atteinte avant)", async () => {
    const blocks = Array.from({ length: 30 }, (_, i) => ({ id: `c${i}`, type: "code", language: null, code: "x".repeat(19_000) }));
    const r = await page(blocks);
    expect([400, 413]).toContain(r.status);
    if (r.status === 400) expect(detailPaths(r)).toContain("blocks");
  });
});

describe("Blog : format « blocks » (§4 étendu)", () => {
  const blogPost = (body: Record<string, unknown>) => request(ctx.app).post("/api/blog/posts").set(auth).send({ title: `Article ${++n}`, ...body });

  it("format par défaut « markdown » ; blocks null", async () => {
    const r = await blogPost({ content: "Du **markdown**." });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    expect(r.body.format).toBe("markdown");
    expect(r.body.blocks).toBeNull();
  });

  it("format « blocks » : content \"\" accepté, readingTime et excerpt calculés sur le texte des blocs", async () => {
    const words = Array.from({ length: 450 }, (_, i) => `mot${i}`).join(" ");
    const r = await blogPost({ format: "blocks", content: "", blocks: [{ id: "a", type: "heading", level: 2, content: [{ text: "Intro" }] }, p("b", words)] });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    expect(r.body.format).toBe("blocks");
    expect(r.body.blocks).toHaveLength(2);
    expect(r.body.readingTime).toBeGreaterThanOrEqual(2);
    expect(String(r.body.excerpt)).toMatch(/Intro|mot0/);
  });

  it("format « blocks » sans blocks ou avec blocks vide → 400 ; blocs invalides → 400", async () => {
    expectApiError(await blogPost({ format: "blocks", content: "" }), 400, "VALIDATION_ERROR");
    expectApiError(await blogPost({ format: "blocks", content: "", blocks: [] }), 400, "VALIDATION_ERROR");
    expectApiError(await blogPost({ format: "blocks", content: "", blocks: [linkP("javascript:alert(1)")] }), 400, "VALIDATION_ERROR");
    expectApiError(await blogPost({ format: "html", content: "<b>x</b>" }), 400, "VALIDATION_ERROR");
  });

  it("PATCH convertit un article markdown en blocs", async () => {
    const created = await blogPost({ content: "Texte." });
    const r = await request(ctx.app).patch(`/api/blog/posts/${created.body.id}`).set(auth).send({ format: "blocks", blocks: [p("a", "Converti")] });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.format).toBe("blocks");
    expect(r.body.blocks).toEqual([p("a", "Converti")]);
  });
});

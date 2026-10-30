import sharp from "sharp";
import request from "supertest";
import { afterEach, describe, expect, it } from "vitest";
import { bearer, buildApp, detailPaths, expectApiError, login } from "./helpers.js";

/** Q28 — API v1.9 §6 bis : réglage `linkedin` (CONTENT §12) et CSP v1.9 (frame-src https:, badge LinkedIn). */

const SKILLS = "JavaScript • TypeScript • Express • React • Vue.JS • Tailwind • PHP • Symfony • Agile • Git/GitHub • API REST • Postman • Socket • HTML/CSS • Docker • Vitest • Jest • POO • Figma • Python • SQL • NoSQL • NodeJS • CLI • Linux • LLM • Claude • Ollama • Spring boot • CI/CD".split(" • ");
const KEYS = ["about", "bannerUrl", "connections", "education", "experiences", "headline", "location", "name", "photoUrl", "recommendations", "showBadge", "skills", "vanity"];

let ctx: ReturnType<typeof buildApp>;
let auth: { Authorization: string };
afterEach(() => ctx?.cleanup());
async function setup() {
  ctx = buildApp();
  auth = bearer(await login(ctx.app));
}
const patch = (linkedin: unknown) => request(ctx.app).patch("/api/settings").set(auth).send({ linkedin });
const get = async () => (await request(ctx.app).get("/api/settings")).body.linkedin;

describe("settings.linkedin — défauts (CONTENT §12)", () => {
  it("GET public : objet complet pré-rempli depuis le CV", async () => {
    await setup();
    const li = await get();
    expect(Object.keys(li).sort()).toEqual(KEYS);
    expect(li).toMatchObject({
      vanity: "ressane-messioughi",
      name: "Ressane Messioughi",
      headline: "Développeur Web Junior · React · Node.js · Express",
      location: "Lyon, Auvergne-Rhône-Alpes, France",
      connections: null,
      bannerUrl: null,
      photoUrl: null,
      recommendations: [],
      showBadge: true,
    });
    expect(li.about.length).toBeGreaterThan(20);
    expect(li.experiences).toHaveLength(2);
    expect(li.experiences[0]).toMatchObject({ title: "Développeur Web", company: "La Plateforme", location: "Lyon", start: "2025", end: "2026" });
    expect(li.experiences[1]).toMatchObject({ title: "Freelance", company: "MR.WEB", location: "Lyon", start: "2026", end: null, description: "Agence Web — Création de site vitrine, SaaS, boutique e-commerce." });
    expect(li.education).toHaveLength(2);
    for (const e of li.education) expect(e).toMatchObject({ start: null, end: null });
    expect(li.skills).toEqual(SKILLS);
  });
});

describe("settings.linkedin — PATCH", () => {
  it("fusion par champ ; tableaux remplacés entièrement", async () => {
    await setup();
    const before = await get();
    const r = await patch({ name: "R. M.", skills: ["Rust"], recommendations: [{ author: "Alice", role: "CTO", text: "Très bien." }] });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.linkedin).toMatchObject({ name: "R. M.", skills: ["Rust"], recommendations: [{ author: "Alice", role: "CTO", text: "Très bien." }] });
    expect(r.body.linkedin.headline).toBe(before.headline);
    expect(r.body.linkedin.experiences).toEqual(before.experiences);
    const r2 = await patch({ experiences: [{ title: "Dev", company: "Acme", location: null, start: "2024", end: null, description: "" }] });
    expect(r2.body.linkedin.experiences).toHaveLength(1);
    expect((await get()).skills).toEqual(["Rust"]);
  });

  it("valeurs limites acceptées (≤ 30 expériences, ≤ 50 compétences, vanity 100 car.)", async () => {
    await setup();
    const exp = { title: "T", company: "C", location: null, start: "2020", end: null, description: "d".repeat(2000) };
    const r = await patch({
      vanity: "a".repeat(100),
      experiences: Array.from({ length: 30 }, () => exp),
      skills: Array.from({ length: 50 }, (_, i) => `S${i}`.padEnd(80, "x")),
      education: Array.from({ length: 20 }, () => ({ school: "E", degree: "", start: null, end: null, description: "" })),
      recommendations: Array.from({ length: 20 }, () => ({ author: "A", role: "", text: "t".repeat(3000) })),
      about: "a".repeat(2600),
      connections: "500+",
      showBadge: false,
    });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.linkedin.showBadge).toBe(false);
  });

  it.each([
    ["vanity majuscules/espace", { vanity: "Ressane M" }, "linkedin.vanity"],
    ["vanity trop court", { vanity: "ab" }, "linkedin.vanity"],
    ["vanity > 100", { vanity: "a".repeat(101) }, "linkedin.vanity"],
    ["name vide", { name: "" }, "linkedin.name"],
    ["name > 100", { name: "n".repeat(101) }, "linkedin.name"],
    ["headline > 220", { headline: "h".repeat(221) }, "linkedin.headline"],
    ["location > 100", { location: "l".repeat(101) }, "linkedin.location"],
    ["connections > 20", { connections: "c".repeat(21) }, "linkedin.connections"],
    ["about > 2600", { about: "a".repeat(2601) }, "linkedin.about"],
    ["bannerUrl javascript:", { bannerUrl: "javascript:alert(1)" }, "linkedin.bannerUrl"],
    ["photoUrl http:", { photoUrl: "http://exemple.fr/a.png" }, "linkedin.photoUrl"],
    ["31 expériences", { experiences: Array.from({ length: 31 }, () => ({ title: "T", company: "C", location: null, start: "2020", end: null, description: "" })) }, "linkedin.experiences"],
    ["expérience sans titre", { experiences: [{ title: "", company: "C", location: null, start: "2020", end: null, description: "" }] }, "linkedin.experiences.0.title"],
    ["21 formations", { education: Array.from({ length: 21 }, () => ({ school: "E", degree: "", start: null, end: null, description: "" })) }, "linkedin.education"],
    ["51 compétences", { skills: Array.from({ length: 51 }, (_, i) => `S${i}`) }, "linkedin.skills"],
    ["compétence > 80", { skills: ["x".repeat(81)] }, "linkedin.skills.0"],
    ["recommandation sans texte", { recommendations: [{ author: "A", role: "", text: "" }] }, "linkedin.recommendations.0.text"],
    ["showBadge non booléen", { showBadge: "oui" }, "linkedin.showBadge"],
  ])("400 : %s (path %s)", async (_l, body, pathExpected) => {
    await setup();
    const res = await patch(body);
    expectApiError(res, 400, "VALIDATION_ERROR");
    expect(detailPaths(res)).toContain(pathExpected);
  });

  it("objet vide ou null → 400 path linkedin ; sans jeton → 401", async () => {
    await setup();
    for (const body of [{}, null]) {
      const res = await patch(body);
      expectApiError(res, 400, "VALIDATION_ERROR");
      expect(detailPaths(res)).toContain("linkedin");
    }
    expectApiError(await request(ctx.app).patch("/api/settings").send({ linkedin: { name: "X" } }), 401, "UNAUTHORIZED");
  });

  it("imageVariants : bannerUrl et photoUrl /uploads ont leurs variantes", async () => {
    await setup();
    const up = async () =>
      (await request(ctx.app).post("/api/uploads").set(auth).attach("file", await sharp({ create: { width: 1200, height: 400, channels: 3, background: "#123456" } }).png().toBuffer(), { filename: "b.png", contentType: "image/png" })).body;
    const [banner, photo] = [await up(), await up()];
    const r = await patch({ bannerUrl: banner.url, photoUrl: photo.url });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.imageVariants[banner.url]).toEqual(banner.variants);
    expect(r.body.imageVariants[photo.url]).toEqual(photo.variants);
  });
});

describe("CSP v1.9", () => {
  const directive = (csp: string, name: string) => csp.split(";").map((d) => d.trim()).find((d) => d.startsWith(`${name} `)) ?? "";
  it("frame-src 'self' https: (pas http:) ; script-src et style-src autorisent platform.linkedin.com", async () => {
    ctx = buildApp();
    const csp = String((await request(ctx.app).get("/api/health")).headers["content-security-policy"]);
    const frame = directive(csp, "frame-src").split(/\s+/);
    expect(frame).toEqual(expect.arrayContaining(["'self'", "https:"]));
    expect(frame).not.toContain("http:");
    expect(frame).not.toContain("*");
    expect(directive(csp, "script-src")).toMatch(/https:\/\/platform\.linkedin\.com(\/badges\/js\/profile\.js)?(\s|$)/);
    expect(directive(csp, "style-src")).toMatch(/https:\/\/platform\.linkedin\.com/);
    expect(directive(csp, "script-src")).not.toMatch(/'unsafe-(inline|eval)'|\shttps:(\s|$)/);
  });
  it("Q31 (v1.9.1, S-15) : script-src https://badges.linkedin.com/profile (chemin exact), style-src https://static.licdn.com, script-src sans unsafe-*", async () => {
    ctx = buildApp();
    const csp = String((await request(ctx.app).get("/api/health")).headers["content-security-policy"]);
    const script = directive(csp, "script-src").split(/\s+/);
    expect(script).toContain("https://badges.linkedin.com/profile");
    expect(script.filter((t) => t.includes("badges.linkedin.com"))).toEqual(["https://badges.linkedin.com/profile"]);
    expect(script.join(" ")).not.toMatch(/'unsafe-(inline|eval)'/);
    expect(directive(csp, "style-src").split(/\s+/)).toContain("https://static.licdn.com");
  });
});

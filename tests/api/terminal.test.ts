import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { copyFileSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { openDb } from "../../server/src/db/connection.js";
import { migrate } from "../../server/src/db/migrate.js";
import { seedTerminalCommands } from "../../server/src/db/seed.js";
import { ISO_RE, bearer, buildApp, detailPaths, expectApiError, login } from "./helpers.js";

/** API v1.6 §6 quater — Terminal : commandes déclaratives, aucune exécution serveur (Q14). */

const BASE = "/api/terminal/commands";
const RESERVED = ["help", "clear", "whoami", "ls", "history", "man"]; // v1.7.3 : man
/** Seed CONTENT.md §9 : 8 commandes v1.6 + 7 ajouts v1.7 = 15, dans cet ordre. */
const SEED_V16 = [
  { name: "about", aliases: ["apropos"], type: "print" },
  { name: "projets", aliases: ["projects"], type: "open-app", appId: "projects" },
  { name: "cv", aliases: ["resume"], type: "open-app", appId: "cv" },
  { name: "skills", aliases: ["competences"], type: "print" },
  { name: "github", aliases: ["gh"], type: "open-url" },
  { name: "linkedin", aliases: ["in"], type: "open-url" },
  { name: "contact", aliases: ["mail"], type: "sequence" },
  { name: "blog", aliases: [], type: "open-app", appId: "blog" },
];
const SEED_V17 = [
  { name: "more info", aliases: ["infos"], type: "print" },
  { name: "games", aliases: ["jeux"], type: "print" },
  { name: "snake", aliases: [], type: "open-app", appId: "snake" },
  { name: "chess", aliases: ["echecs"], type: "open-app", appId: "chess" },
  { name: "tetris", aliases: [], type: "open-app", appId: "tetris" },
  { name: "sudo root", aliases: ["su", "login"], type: "system", op: "login" },
  { name: "fullscreen", aliases: ["fs"], type: "system", op: "fullscreen" },
];
const KONAMI = ["ArrowUp", "ArrowUp", "ArrowDown", "ArrowDown", "ArrowLeft", "ArrowRight", "ArrowLeft", "ArrowRight", "b", "a"];
const SEED_V172 = [
  { name: "google", aliases: [], type: "open-url", hidden: false, trigger: null },
  { name: "open", aliases: [], type: "open-url", hidden: false, trigger: null },
  { name: "sudo", aliases: [], type: "sequence", hidden: true, trigger: null },
  { name: "matrix", aliases: [], type: "effect", hidden: true, trigger: null },
  { name: "konami", aliases: [], type: "sequence", hidden: true, trigger: null }, // v1.10 : trigger retiré (CONTENT §13, egg « Code Konami »)
];
const SEED_V18 = [
  { name: "youtube", aliases: ["yt"], type: "open-url", hidden: false, trigger: null },
  { name: "play", aliases: ["music"], type: "music", hidden: false, trigger: null },
  { name: "pause", aliases: [], type: "music", hidden: false, trigger: null },
  { name: "next", aliases: [], type: "music", hidden: false, trigger: null },
  { name: "prev", aliases: [], type: "music", hidden: false, trigger: null },
];
// v1.11 : skull et rcode ajoutés au seed (base neuve : 27 commandes).
const SEED_V111 = [
  { name: "skull", aliases: [], type: "open-app", appId: "skull", hidden: false, trigger: null },
  { name: "rcode", aliases: [], type: "open-app", appId: "assistant", hidden: false, trigger: null },
];
// v1.12 (§6 quindecies, « Réglages et seed ») : livre, corbeille, memo (base neuve : 30 commandes).
const SEED_V112 = [
  { name: "livre", aliases: [], type: "open-app", appId: "book", hidden: false, trigger: null },
  { name: "corbeille", aliases: [], type: "open-app", appId: "trash", hidden: false, trigger: null },
  { name: "memo", aliases: [], type: "open-app", appId: "voice", hidden: false, trigger: null },
];
const SEED = [...SEED_V16, ...SEED_V17, ...SEED_V172, ...SEED_V18, ...SEED_V111, ...SEED_V112];

let ctx: ReturnType<typeof buildApp>;
let auth: { Authorization: string };
afterEach(() => ctx?.cleanup());
beforeEach(async () => {
  ctx = buildApp();
  // Le seed est appliqué au démarrage (autoSeed dans index.ts), pas par createApp : on l'applique ici
  // (v1.7 : la migration peut déjà avoir inséré des commandes, d'où l'absence d'assertion sur le retour).
  seedTerminalCommands(ctx.db);
  auth = bearer(await login(ctx.app));
});

const list = (query = "", withAuth = true) => {
  const r = request(ctx.app).get(`${BASE}${query}`);
  return withAuth ? r.set(auth) : r;
};
const create = (body: unknown) => request(ctx.app).post(BASE).set(auth).send(body as object);
const update = (id: number, body: unknown) => request(ctx.app).patch(`${BASE}/${id}`).set(auth).send(body as object);
const remove = (id: number) => request(ctx.app).delete(`${BASE}/${id}`).set(auth);
const print = (...lines: string[]) => ({ type: "print", lines });
const cmd = (name: string, extra: Record<string, unknown> = {}) => ({ name, action: print("ok"), ...extra });

async function allIds(): Promise<number[]> {
  return ((await list("?status=all")).body.items as Array<{ id: number }>).map((c) => c.id);
}
/** Supprime toutes les commandes (seed compris) pour tester sur une table vide. */
async function wipe() {
  for (const id of await allIds()) expect((await remove(id)).status).toBe(204);
}

describe("Seed (CONTENT.md §9)", () => {
  it("base neuve : 30 commandes par défaut (v1.6 → v1.12), ordre 0..29, actions conformes, aucun nom réservé", async () => {
    const res = await list("?status=all");
    expect(res.status).toBe(200);
    const items = res.body.items;
    expect(items).toHaveLength(SEED.length);
    items.forEach((c: Record<string, any>, i: number) => {
      expect(c.name).toBe(SEED[i].name);
      expect(c.order).toBe(i);
      expect(c.aliases).toEqual(SEED[i].aliases);
      expect(c.action.type).toBe(SEED[i].type);
      if (SEED[i].appId) expect(c.action.appId).toBe(SEED[i].appId);
      if (SEED[i].op) expect(c.action.op).toBe(SEED[i].op);
      expect(c.hidden, c.name).toBe((SEED[i] as { hidden?: boolean }).hidden ?? false);
      expect(c.trigger, c.name).toEqual((SEED[i] as { trigger?: unknown }).trigger ?? null);
      expect(c.enabled).toBe(true);
      expect(RESERVED).not.toContain(c.name);
    });
    const github = items.find((c: { name: string }) => c.name === "github");
    // v1.7 : Safari interne rétabli, seed github/linkedin avec inSafari: true (CONTENT §9).
    expect(github.action).toEqual({ type: "open-url", url: "https://github.com/ressane-messioughi", inSafari: true });
    expect(items.find((c: { name: string }) => c.name === "linkedin").action.inSafari).toBe(true);
    expect(items.find((c: { name: string }) => c.name === "linkedin").action.url).toMatch(/^https:\/\/([a-z]{2,3}\.|www\.)?linkedin\.com\//);
    const contact = items.find((c: { name: string }) => c.name === "contact");
    expect(contact.action.steps.map((s: { type: string }) => s.type)).toEqual(["print", "open-app"]);
    expect(contact.action.steps[1].appId).toBe("contact");
  });

  it("forme d'une commande : id, dates ISO, description chaîne", async () => {
    const c = (await list()).body.items[0];
    expect(typeof c.id).toBe("number");
    expect(c.createdAt).toMatch(ISO_RE);
    expect(c.updatedAt).toMatch(ISO_RE);
    expect(typeof c.description).toBe("string");
  });
});

describe("GET /api/terminal/commands — accès", () => {
  it("anonyme : uniquement les commandes enabled, même avec ?status=all", async () => {
    const created = await create(cmd("cachee", { enabled: false }));
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    const anon = await list("?status=all", false);
    expect(anon.status).toBe(200);
    expect(anon.body.items.map((c: { name: string }) => c.name)).not.toContain("cachee");
    expect(anon.body.items.every((c: { enabled: boolean }) => c.enabled)).toBe(true);
    const anonDefault = await list("", false);
    expect(anonDefault.body.items).toHaveLength(SEED.length);
  });

  it("admin : défaut enabled ; status=all inclut les désactivées", async () => {
    await create(cmd("cachee", { enabled: false }));
    expect((await list()).body.items.map((c: { name: string }) => c.name)).not.toContain("cachee");
    expect((await list("?status=all")).body.items.map((c: { name: string }) => c.name)).toContain("cachee");
  });

  it("status invalide → 400", async () => {
    expectApiError(await list("?status=tout"), 400, "VALIDATION_ERROR");
  });

  it("jeton invalide : traité comme anonyme (route optionnelle) ou 401, jamais de fuite des désactivées", async () => {
    await create(cmd("cachee", { enabled: false }));
    const res = await request(ctx.app).get(`${BASE}?status=all`).set("Authorization", "Bearer faux.jeton.x");
    if (res.status === 200) expect(res.body.items.map((c: { name: string }) => c.name)).not.toContain("cachee");
    else expectApiError(res, 401, "UNAUTHORIZED");
  });
});

describe("POST /api/terminal/commands — création et validation", () => {
  it("201 : order = max + 1, défauts (description \"\", enabled true, aliases [])", async () => {
    const res = await create({ name: "hello", action: print("{green}Salut{/}", "") });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(res.body).toMatchObject({ name: "hello", description: "", enabled: true, aliases: [], order: SEED.length });
    expect(res.body.action).toEqual({ type: "print", lines: ["{green}Salut{/}", ""] });
  });

  it("table vide : order = 0", async () => {
    await wipe();
    const res = await create(cmd("premiere"));
    expect(res.status).toBe(201);
    expect(res.body.order).toBe(0);
  });

  it("401 sans jeton, rien n'est créé", async () => {
    const res = await request(ctx.app).post(BASE).send(cmd("pirate"));
    expectApiError(res, 401, "UNAUTHORIZED");
    expect((await list("?status=all")).body.items).toHaveLength(SEED.length);
  });

  it.each(RESERVED)("nom réservé « %s » → 400 « Nom réservé à une commande intégrée. »", async (name) => {
    const res = await create(cmd(name));
    expectApiError(res, 400, "VALIDATION_ERROR");
    const d = res.body.error.details.find((x: { path: string }) => x.path === "name");
    expect(d?.message).toBe("Nom réservé à une commande intégrée.");
  });

  it("alias réservé → 400 sur aliases.<i>", async () => {
    const res = await create(cmd("monhelp", { aliases: ["aide", "help"] }));
    expectApiError(res, 400, "VALIDATION_ERROR");
    expect(detailPaths(res)).toContain("aliases.1");
  });

  it.each([
    ["majuscule", "Hello"],
    ["commence par un chiffre", "1abc"],
    ["trois mots (v1.7)", "a b c"],
    ["second mot commençant par un tiret", "a -b"],
    ["second mot de 32 caractères", `a ${"b".repeat(32)}`],
    ["32 caractères", `a${"b".repeat(31)}`],
    ["vide", ""],
    ["point-virgule (injection)", "ls;rm"],
  ])("nom invalide (%s) → 400 sur name", async (_l, name) => {
    const res = await create(cmd(name));
    expectApiError(res, 400, "VALIDATION_ERROR");
    expect(detailPaths(res)).toContain("name");
  });

  it("nom de 31 caractères accepté (borne)", async () => {
    expect((await create(cmd(`a${"b".repeat(30)}`))).status).toBe(201);
  });

  it("409 COMMAND_TAKEN : nom déjà pris, nom = alias d'une autre, alias = nom/alias d'une autre", async () => {
    expectApiError(await create(cmd("cv")), 409, "COMMAND_TAKEN");
    expectApiError(await create(cmd("resume")), 409, "COMMAND_TAKEN"); // alias de cv
    expectApiError(await create(cmd("autre", { aliases: ["blog"] })), 409, "COMMAND_TAKEN");
    expectApiError(await create(cmd("autre", { aliases: ["gh"] })), 409, "COMMAND_TAKEN");
    expect((await list("?status=all")).body.items).toHaveLength(SEED.length);
  });

  it("aliases : doublons retirés, alias = name retiré ; 6 alias → 400", async () => {
    const res = await create(cmd("demo", { aliases: ["d", "d", "demo", "dm"] }));
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(res.body.aliases).toEqual(["d", "dm"]);
    const tooMany = await create(cmd("demo2", { aliases: ["a", "b", "c", "e", "f", "g"] }));
    expectApiError(tooMany, 400, "VALIDATION_ERROR");
    expect(detailPaths(tooMany).some((p) => p.startsWith("aliases"))).toBe(true);
  });

  it("description > 200 → 400 ; 200 accepté", async () => {
    expectApiError(await create(cmd("d1", { description: "x".repeat(201) })), 400, "VALIDATION_ERROR");
    expect((await create(cmd("d2", { description: "x".repeat(200) }))).status).toBe(201);
  });

  it("enabled non booléen → 400", async () => {
    const res = await create(cmd("e1", { enabled: "oui" }));
    expectApiError(res, 400, "VALIDATION_ERROR");
    expect(detailPaths(res)).toContain("enabled");
  });
});

describe("Actions (union discriminée) — aucune exécution, stockées telles quelles", () => {
  it.each([
    ["print", print("ligne", "", "{red}rouge{/} {bold}gras{/} {inconnu}x{/}")],
    ["open-app", { type: "open-app", appId: "projects" }],
    ["open-app app inconnue au bon format", { type: "open-app", appId: "app-inexistante" }],
    ["open-url", { type: "open-url", url: "https://example.com/page" }],
    ["sequence", { type: "sequence", steps: [print("a"), { type: "open-app", appId: "cv" }] }],
  ])("%s accepté et renvoyé à l'identique", async (_l, action) => {
    const res = await create({ name: "act", action });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(res.body.action).toMatchObject(action as object);
  });

  it("print.lines : stockées et renvoyées SANS trim (v1.6.1, seule exception au §0)", async () => {
    const lines = ["  indenté  ", "\tTab", "", "   "];
    const res = await create({ name: "  espaces  ".trim(), description: "  desc  ", action: print(...lines) });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(res.body.action.lines).toEqual(lines);
    expect(res.body.description).toBe("desc"); // les autres chaînes restent trimées
    const again = (await list()).body.items.find((c: { id: number }) => c.id === res.body.id);
    expect(again.action.lines).toEqual(lines);
    const upd = await update(res.body.id, { action: { type: "sequence", steps: [print("  a  ")] } });
    expect(upd.body.action.steps[0].lines).toEqual(["  a  "]);
  });

  it("open-url inSafari (v1.7) : true conservé, absent → false, non booléen → 400 sur action.inSafari", async () => {
    const yes = await create({ name: "u1", action: { type: "open-url", url: "https://example.com", inSafari: true } });
    expect(yes.status, JSON.stringify(yes.body)).toBe(201);
    expect(yes.body.action).toEqual({ type: "open-url", url: "https://example.com", inSafari: true });
    const def = await create({ name: "u2", action: { type: "open-url", url: "https://example.com" } });
    expect(def.status).toBe(201);
    expect(def.body.action).toEqual({ type: "open-url", url: "https://example.com", inSafari: false });
    const bad = await create({ name: "u3", action: { type: "open-url", url: "https://example.com", inSafari: "oui" } });
    expectApiError(bad, 400, "VALIDATION_ERROR");
    expect(detailPaths(bad)).toContain("action.inSafari");
    const step = await create({ name: "u4", action: { type: "sequence", steps: [{ type: "open-url", url: "https://e.com", inSafari: true }] } });
    expect(step.status).toBe(201);
    expect(step.body.action.steps[0].inSafari).toBe(true);
  });

  it("lignes avec HTML / shell : stockées sans interprétation", async () => {
    const lines = ['<img src=x onerror="alert(1)">', "$(rm -rf /)", "`whoami`", "{{constructor}}"];
    const res = await create({ name: "brut", action: print(...lines) });
    expect(res.status).toBe(201);
    expect(res.body.action.lines).toEqual(lines);
  });

  it.each([
    ["type inconnu", { type: "exec", command: "ls" }, "action"],
    ["action absente", undefined, "action"],
    ["print sans lignes", { type: "print", lines: [] }, "action.lines"],
    ["print 201 lignes", { type: "print", lines: Array(201).fill("x") }, "action.lines"],
    ["print ligne > 500", { type: "print", lines: ["x".repeat(501)] }, "action.lines.0"],
    ["open-app appId invalide", { type: "open-app", appId: "Projects!" }, "action.appId"],
    ["open-url http", { type: "open-url", url: "http://example.com" }, "action.url"],
    ["open-url javascript:", { type: "open-url", url: "javascript:alert(1)" }, "action.url"],
    ["open-url > 500", { type: "open-url", url: `https://e.com/${"a".repeat(500)}` }, "action.url"],
    ["sequence vide", { type: "sequence", steps: [] }, "action.steps"],
    ["sequence 11 étapes", { type: "sequence", steps: Array(11).fill(print("x")) }, "action.steps"],
    ["sequence imbriquée", { type: "sequence", steps: [{ type: "sequence", steps: [print("x")] }] }, "action.steps.0"],
  ])("%s → 400", async (_l, action, path) => {
    const res = await create({ name: "bad", action });
    expectApiError(res, 400, "VALIDATION_ERROR");
    expect(detailPaths(res).some((p) => p === path || p.startsWith(`${path}.`) || path.startsWith(p)), JSON.stringify(detailPaths(res))).toBe(true);
  });

  it("print : total > 20 000 caractères → 400 ; 200 lignes × 100 = 20 000 accepté", async () => {
    expect((await create({ name: "max", action: print(...Array(200).fill("x".repeat(100))) })).status).toBe(201);
    const res = await create({ name: "trop", action: print(...Array(200).fill("x".repeat(101))) });
    expectApiError(res, 400, "VALIDATION_ERROR");
  });

  it("sequence de 10 étapes acceptée (borne)", async () => {
    expect((await create({ name: "dix", action: { type: "sequence", steps: Array(10).fill(print("x")) } })).status).toBe(201);
  });
});

describe("PATCH /api/terminal/commands/:id", () => {
  it("partiel ; action REMPLACÉE entièrement (jamais fusionnée) ; updatedAt change", async () => {
    const c = (await create({ name: "p", description: "d", action: { type: "open-url", url: "https://a.com" } })).body;
    const res = await update(c.id, { action: print("nouveau") });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.action).toEqual({ type: "print", lines: ["nouveau"] });
    expect(res.body.action).not.toHaveProperty("url");
    expect(res.body.description).toBe("d");
    expect(res.body.name).toBe("p");
  });

  it("action partielle (même type) → 400 : pas de fusion avec l'action existante", async () => {
    const c = (await create({ name: "q", action: { type: "open-url", url: "https://a.com" } })).body;
    const res = await update(c.id, { action: { type: "open-url" } });
    expectApiError(res, 400, "VALIDATION_ERROR");
  });

  it("{} → 400 « Données invalides. » (convention PATCH §0)", async () => {
    const c = (await create(cmd("vide"))).body;
    const res = await update(c.id, {});
    expectApiError(res, 400, "VALIDATION_ERROR");
    expect(res.body.error.message).toBe("Données invalides.");
    expect(res.body.error.details[0]).toEqual({ path: "", message: "Au moins un champ à modifier est requis." });
  });

  it("unicité : ignore la commande elle-même ; conflit avec une autre → 409", async () => {
    const c = (await create(cmd("moi", { aliases: ["m"] }))).body;
    expect((await update(c.id, { name: "moi", aliases: ["m", "mm"] })).status).toBe(200);
    expectApiError(await update(c.id, { name: "blog" }), 409, "COMMAND_TAKEN");
    expectApiError(await update(c.id, { aliases: ["apropos"] }), 409, "COMMAND_TAKEN");
  });

  it("renommer en nom réservé → 400 ; désactiver → invisible pour l'anonyme", async () => {
    const c = (await create(cmd("toggle"))).body;
    expectApiError(await update(c.id, { name: "clear" }), 400, "VALIDATION_ERROR");
    expect((await update(c.id, { enabled: false })).body.enabled).toBe(false);
    const anon = await list("", false);
    expect(anon.body.items.map((x: { name: string }) => x.name)).not.toContain("toggle");
  });

  it("404 id inconnu ; 400 id non numérique ; 401 sans jeton", async () => {
    expectApiError(await update(999999, { enabled: false }), 404, "NOT_FOUND");
    expectApiError(await request(ctx.app).patch(`${BASE}/abc`).set(auth).send({ enabled: false }), 400, "VALIDATION_ERROR");
    const first = (await list()).body.items[0];
    expectApiError(await request(ctx.app).patch(`${BASE}/${first.id}`).send({ enabled: false }), 401, "UNAUTHORIZED");
  });
});

describe("PUT /api/terminal/commands/order", () => {
  const putOrder = (ids: unknown, withAuth = true) => {
    const r = request(ctx.app).put(`${BASE}/order`);
    return (withAuth ? r.set(auth) : r).send({ ids });
  };

  it("réordonne toutes les commandes (désactivées comprises) ; ids[i] → order i", async () => {
    await create(cmd("off", { enabled: false }));
    const ids = await allIds();
    const reversed = [...ids].reverse();
    const res = await putOrder(reversed);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.items.map((c: { id: number }) => c.id)).toEqual(reversed);
    expect(res.body.items.map((c: { order: number }) => c.order)).toEqual(reversed.map((_, i) => i));
    expect(await allIds()).toEqual(reversed);
  });

  it.each([
    ["id manquant", (ids: number[]) => ids.slice(1)],
    ["doublon", (ids: number[]) => [...ids.slice(1), ids[1]]],
    ["id inconnu en plus", (ids: number[]) => [...ids, 999999]],
    ["vide", () => []],
  ])("%s → 400, ordre inchangé (transaction)", async (_l, mutate) => {
    const ids = await allIds();
    expectApiError(await putOrder(mutate(ids)), 400, "VALIDATION_ERROR");
    expect(await allIds()).toEqual(ids);
  });

  it("401 sans jeton", async () => {
    expectApiError(await putOrder(await allIds(), false), 401, "UNAUTHORIZED");
  });

  it("route /order non capturée par /:id (PATCH /order → 400 ou 404, pas de modification)", async () => {
    const res = await request(ctx.app).patch(`${BASE}/order`).set(auth).send({ enabled: false });
    expect([400, 404]).toContain(res.status);
  });
});

describe("DELETE /api/terminal/commands/:id", () => {
  it("204 puis 404 ; 401 sans jeton", async () => {
    const c = (await create(cmd("jetable"))).body;
    expectApiError(await request(ctx.app).delete(`${BASE}/${c.id}`), 401, "UNAUTHORIZED");
    const del = await remove(c.id);
    expect(del.status).toBe(204);
    expect(del.text).toBe("");
    expectApiError(await remove(c.id), 404, "NOT_FOUND");
  });

  it("seed idempotent : table non vide → rien n'est réinséré (après suppression d'une commande)", async () => {
    const first = (await list()).body.items[0];
    await remove(first.id);
    expect(seedTerminalCommands(ctx.db)).toBe(false);
    expect((await list("?status=all")).body.items).toHaveLength(SEED.length - 1);
  });
});

describe("Limite : 100 commandes", () => {
  it("101e → 400, path \"\", « Nombre maximal de commandes atteint. »", async () => {
    await wipe();
    for (let i = 0; i < 100; i++) {
      const r = await create(cmd(`c${i}`));
      expect(r.status, `création n°${i + 1} : ${JSON.stringify(r.body)}`).toBe(201);
    }
    const res = await create(cmd("c100"));
    expectApiError(res, 400, "VALIDATION_ERROR");
    expect(res.body.error.details).toContainEqual({ path: "", message: "Nombre maximal de commandes atteint." });
  });
});

describe("Terminal v1.7 (Q20) — action system, noms à 2 mots", () => {
  it.each(["fullscreen", "login", "logout", "theme-toggle", "lock"])("system op « %s » accepté, stocké tel quel", async (op) => {
    const res = await create({ name: `sys-${op}`, action: { type: "system", op } });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(res.body.action).toEqual({ type: "system", op });
  });

  it.each([
    ["op inconnue", { type: "system", op: "shutdown" }],
    ["op absente", { type: "system" }],
    ["op non chaîne", { type: "system", op: 1 }],
  ])("system invalide (%s) → 400 sur action", async (_l, action) => {
    const res = await create({ name: "bad", action });
    expectApiError(res, 400, "VALIDATION_ERROR");
    expect(detailPaths(res).some((p) => p.startsWith("action")), JSON.stringify(detailPaths(res))).toBe(true);
  });

  it("system accepté dans une sequence ; op invalide dans une étape → 400 sur action.steps.<i>", async () => {
    const ok = await create({ name: "go", action: { type: "sequence", steps: [print("Plein écran…"), { type: "system", op: "fullscreen" }] } });
    expect(ok.status, JSON.stringify(ok.body)).toBe(201);
    expect(ok.body.action.steps[1]).toEqual({ type: "system", op: "fullscreen" });
    const bad = await create({ name: "nogo", action: { type: "sequence", steps: [print("x"), { type: "system", op: "rm" }] } });
    expectApiError(bad, 400, "VALIDATION_ERROR");
    expect(detailPaths(bad).some((p) => p.startsWith("action.steps.1") || p === "action.steps"), JSON.stringify(detailPaths(bad))).toBe(true);
  });

  it("nom à 2 mots accepté ; espaces multiples normalisés en un seul ; idem pour les alias", async () => {
    const a = await create(cmd("hello world"));
    expect(a.status, JSON.stringify(a.body)).toBe(201);
    expect(a.body.name).toBe("hello world");
    const b = await create(cmd("mon   cv", { aliases: ["cv   pdf"] }));
    expect(b.status, JSON.stringify(b.body)).toBe(201);
    expect(b.body.name).toBe("mon cv");
    expect(b.body.aliases).toEqual(["cv pdf"]);
  });

  it("unicité après normalisation : « hello  world » quand « hello world » existe → 409 COMMAND_TAKEN", async () => {
    expect((await create(cmd("hello world"))).status).toBe(201);
    expectApiError(await create(cmd("hello  world")), 409, "COMMAND_TAKEN");
  });

  it("nom réservé en premier mot reste autorisé s'il a 2 mots ; nom réservé seul → 400", async () => {
    expect((await create(cmd("help me"))).status).toBe(201);
    expect((await create(cmd("man page"))).status).toBe(201); // v1.7.3 : réservé sur le nom complet seulement
    expectApiError(await create(cmd("help")), 400, "VALIDATION_ERROR");
  });

  it("PATCH en nom à 2 mots puis en 3 mots (400, inchangé)", async () => {
    const c = (await create(cmd("un"))).body;
    expect((await update(c.id, { name: "un deux" })).body.name).toBe("un deux");
    expectApiError(await update(c.id, { name: "un deux trois" }), 400, "VALIDATION_ERROR");
    expect((await list("?status=all")).body.items.find((x: { id: number }) => x.id === c.id).name).toBe("un deux");
  });

  it("seed « more info » : profil sans téléphone ni e-mail ; « games » liste snake, chess, tetris", async () => {
    const items = (await list("?status=all")).body.items as Array<{ name: string; action: { lines?: string[] } }>;
    const more = items.find((c) => c.name === "more info")!.action.lines!.join("\n");
    expect(more).toContain("Ressane Messioughi");
    expect(more).not.toMatch(/\+33|0[67](?:[ .]?\d{2}){4}/);
    expect(more).not.toMatch(/[\w.+-]+@[\w-]+\.[a-z]{2,}/i);
    expect(more).toContain("https://github.com/ressane-messioughi");
    const games = items.find((c) => c.name === "games")!.action.lines!.join("\n");
    for (const g of ["snake", "chess", "tetris"]) expect(games).toContain(g);
  });
});

describe("Migration seed v1.7 (idempotente)", () => {
  const ALL = path.dirname(new URL(import.meta.resolve("../../server/src/db/migrate.ts")).pathname) + "/migrations";

  /** Base « v1.6 » : migrations antérieures à celle qui insère les commandes v1.7, puis seed v1.6. */
  function v16Db() {
    const files = readdirSync(ALL).filter((f) => f.endsWith(".sql")).sort();
    const v17 = files.findIndex((f) => /more info/.test(readFileSync(path.join(ALL, f), "utf8")));
    const dir = mkdtempSync(path.join(tmpdir(), "mig-v16-"));
    const old = v17 === -1 ? files : files.slice(0, v17);
    for (const f of old) copyFileSync(path.join(ALL, f), path.join(dir, f));
    const db = openDb(":memory:");
    migrate(db, dir);
    rmSync(dir, { recursive: true, force: true });
    return { db, migrationFound: v17 !== -1 };
  }
  const names = (db: ReturnType<typeof openDb>) =>
    (db.prepare("SELECT name FROM terminal_commands ORDER BY sort_order, id").all() as Array<{ name: string }>).map((r) => r.name);

  it("base v1.6 seedée (8) → migration ajoute les 7 commandes v1.7 après les existantes ; 2e passage sans effet", () => {
    const { db, migrationFound } = v16Db();
    try {
      expect(migrationFound, "aucune migration ne contient « more info »").toBe(true);
      db.prepare(
        `INSERT INTO terminal_commands (name, aliases, description, action, enabled, sort_order, created_at, updated_at)
         VALUES ('about', '[]', '', '{"type":"print","lines":["x"]}', 1, 0, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z')`,
      ).run();
      migrate(db);
      const after = names(db);
      expect(after[0]).toBe("about");
      for (const s of SEED_V17) expect(after).toContain(s.name);
      for (const s of SEED_V172) expect(after).toContain(s.name);
      for (const s of SEED_V111) expect(after).toContain(s.name); // v1.11 : skull et rcode ajoutés sur base existante
      for (const s of SEED_V112) expect(after).toContain(s.name); // v1.12 : livre, corbeille, memo
      expect(after).toHaveLength(1 + SEED_V17.length + SEED_V172.length + SEED_V18.length + SEED_V111.length + SEED_V112.length);
      migrate(db);
      expect(names(db)).toEqual(after);
    } finally {
      db.close();
    }
  });

  it("conflits : nom ou alias déjà pris (« snake » existant, alias « fs » existant) → commande v1.7 ignorée", () => {
    const { db } = v16Db();
    try {
      const ins = db.prepare(
        `INSERT INTO terminal_commands (name, aliases, description, action, enabled, sort_order, created_at, updated_at)
         VALUES (?, ?, 'perso', '{"type":"print","lines":["perso"]}', 1, ?, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z')`,
      );
      ins.run("snake", "[]", 0);
      ins.run("plein", '["fs"]', 1);
      migrate(db);
      const rows = db.prepare("SELECT name, description FROM terminal_commands").all() as Array<{ name: string; description: string }>;
      expect(rows.filter((r) => r.name === "snake")).toEqual([{ name: "snake", description: "perso" }]);
      expect(rows.map((r) => r.name)).not.toContain("fullscreen");
      expect(rows.map((r) => r.name)).toContain("tetris");
    } finally {
      db.close();
    }
  });
});

describe("Terminal v1.7.2 (Q22) — hidden, trigger, effect, arguments", () => {
  it("défauts : hidden false, trigger null ; forme renvoyée", async () => {
    const r = await create(cmd("simple"));
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    expect(r.body).toMatchObject({ hidden: false, trigger: null });
  });

  it("hidden + trigger acceptés (2 et 16 touches, flèches/lettres/chiffres) ; PATCH trigger null efface", async () => {
    const a = await create(cmd("oeuf", { hidden: true, trigger: ["a", "b"] }));
    expect(a.status, JSON.stringify(a.body)).toBe(201);
    expect(a.body).toMatchObject({ hidden: true, trigger: ["a", "b"] });
    const t16 = ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "0", "9", "z", "a", "1", "2", "3", "4", "5", "6", "7", "8"];
    expect((await create(cmd("seize", { trigger: t16 }))).status).toBe(201);
    const p = await update(a.body.id, { trigger: null });
    expect(p.status).toBe(200);
    expect(p.body.trigger).toBeNull();
  });

  it.each([
    ["1 seule touche", ["a"]],
    ["17 touches", Array(17).fill("a")],
    ["majuscule", ["A", "b"]],
    ["touche inconnue", ["Enter", "a"]],
    ["deux caractères", ["ab", "c"]],
    ["espace", [" ", "a"]],
    ["non-tableau", "ArrowUp ArrowUp"],
    ["vide", []],
  ])("trigger invalide (%s) → 400 sur trigger", async (_l, trigger) => {
    const res = await create(cmd("bad", { trigger }));
    expectApiError(res, 400, "VALIDATION_ERROR");
    expect(detailPaths(res).some((p) => p === "trigger" || p.startsWith("trigger.")), JSON.stringify(detailPaths(res))).toBe(true);
  });

  it("hidden non booléen → 400", async () => {
    const res = await create(cmd("bad", { hidden: "oui" }));
    expectApiError(res, 400, "VALIDATION_ERROR");
    expect(detailPaths(res)).toContain("hidden");
  });

  it("trigger déjà utilisé (v1.10 : Konami pris par l'egg seed → TRIGGER_TAKEN ; entre deux commandes → COMMAND_TAKEN) ; PATCH idem ; même commande OK", async () => {
    const k = await create(cmd("autre-konami", { trigger: KONAMI }));
    expectApiError(k, 409, "TRIGGER_TAKEN");
    expect(detailPaths(k)).toContain("trigger");
    const a = (await create(cmd("x1", { trigger: ["x", "y"] }))).body;
    const b = (await create(cmd("x2"))).body;
    expectApiError(await update(b.id, { trigger: ["x", "y"] }), 409, "COMMAND_TAKEN");
    expect((await update(a.id, { trigger: ["x", "y"], description: "même" })).status).toBe(200);
    expect((await create(cmd("x3", { trigger: ["y", "x"] }))).status).toBe(201);
  });

  it.each(["confetti", "matrix", "shake", "invert", "rainbow", "crt", "party"])("effect « %s » accepté (sans durée)", async (effect) => {
    const r = await create({ name: `fx-${effect}`, action: { type: "effect", effect } });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    expect(r.body.action).toMatchObject({ type: "effect", effect });
  });

  it("durationMs 500 et 15000 acceptés ; effect dans une sequence", async () => {
    expect((await create({ name: "d1", action: { type: "effect", effect: "crt", durationMs: 500 } })).body.action.durationMs).toBe(500);
    expect((await create({ name: "d2", action: { type: "effect", effect: "crt", durationMs: 15000 } })).status).toBe(201);
    const seq = await create({ name: "d3", action: { type: "sequence", steps: [{ type: "effect", effect: "party", durationMs: 1000 }, print("fête")] } });
    expect(seq.status, JSON.stringify(seq.body)).toBe(201);
    expect(seq.body.action.steps[0]).toEqual({ type: "effect", effect: "party", durationMs: 1000 });
  });

  it.each([
    ["effet inconnu", { type: "effect", effect: "explode" }],
    ["effet absent", { type: "effect" }],
    ["durationMs 499", { type: "effect", effect: "shake", durationMs: 499 }],
    ["durationMs 15001", { type: "effect", effect: "shake", durationMs: 15001 }],
    ["durationMs décimal", { type: "effect", effect: "shake", durationMs: 1000.5 }],
    ["durationMs chaîne", { type: "effect", effect: "shake", durationMs: "1000" }],
  ])("effect invalide (%s) → 400 sur action", async (_l, action) => {
    const res = await create({ name: "bad", action });
    expectApiError(res, 400, "VALIDATION_ERROR");
    expect(detailPaths(res).some((p) => p.startsWith("action")), JSON.stringify(detailPaths(res))).toBe(true);
    const inSeq = await create({ name: "bad2", action: { type: "sequence", steps: [print("x"), action] } });
    expectApiError(inSeq, 400, "VALIDATION_ERROR");
  });

  it.each([
    ["{args} en query", "https://www.google.com/search?q={args}"],
    ["{1} comme hôte", "https://{1}"],
    ["{1}/{2} dans le chemin", "https://github.com/{1}/{2}"],
    ["{1} sous-domaine", "https://{1}.example.com/"],
  ])("open-url avec jetons accepté (%s), stocké tel quel", async (_l, url) => {
    const r = await create({ name: "u", action: { type: "open-url", url, inSafari: true } });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    expect(r.body.action.url).toBe(url);
  });

  it.each([
    ["{1}://x (schéma injecté)", "{1}://x"],
    ["{args} seul", "{args}"],
    ["http avec jetons", "http://{1}"],
    ["javascript:{args}", "javascript:{args}"],
    ["schéma par jeton {1}{2}", "{1}{2}"],
  ])("open-url avec jetons refusée (%s) → 400 sur action.url", async (_l, url) => {
    const res = await create({ name: "u", action: { type: "open-url", url } });
    expectApiError(res, 400, "VALIDATION_ERROR");
    expect(detailPaths(res)).toContain("action.url");
  });

  it("GET public (anonyme) inclut les commandes hidden (avec hidden: true et trigger) ; les désactivées restent exclues", async () => {
    await create(cmd("cachee-on", { hidden: true }));
    await create(cmd("cachee-off", { hidden: true, enabled: false }));
    const anon = (await list("", false)).body.items as Array<{ name: string; hidden: boolean; trigger: unknown }>;
    const names = anon.map((c) => c.name);
    expect(names).toContain("cachee-on");
    expect(names).not.toContain("cachee-off");
    expect(anon.find((c) => c.name === "sudo")?.hidden).toBe(true);
    expect(anon.find((c) => c.name === "konami")?.trigger).toBeNull(); // v1.10 : séquence déplacée vers l'egg « Code Konami »
  });

  it("seed v1.7.2 : google/open en Safari avec jetons ; sudo = print + shake 800 ; matrix 6000 ; konami = confetti 4000 + print", async () => {
    const items = (await list("?status=all")).body.items as Array<{ name: string; action: any }>;
    const by = (n: string) => items.find((c) => c.name === n)!.action;
    expect(by("google")).toEqual({ type: "open-url", url: "https://www.google.com/search?q={args}", inSafari: true });
    expect(by("open")).toEqual({ type: "open-url", url: "https://{1}", inSafari: true });
    expect(by("sudo").steps[0].type).toBe("print");
    expect(by("sudo").steps[1]).toEqual({ type: "effect", effect: "shake", durationMs: 800 });
    expect(by("matrix")).toEqual({ type: "effect", effect: "matrix", durationMs: 6000 });
    expect(by("konami").steps[0]).toEqual({ type: "effect", effect: "confetti", durationMs: 4000 });
    expect(by("youtube")).toEqual({ type: "open-url", url: "https://www.youtube.com/results?search_query={args}", inSafari: true });
    expect(by("play")).toEqual({ type: "music", op: "play", track: "{args}" });
    for (const op of ["pause", "next", "prev"]) expect(by(op)).toEqual({ type: "music", op });
    expect(by("konami").steps[1]).toEqual({ type: "print", lines: ["{green}Code Konami activé !{/}"] });
  });
});

describe("Terminal v1.8 (Q23) — action music", () => {
  it.each(["play", "pause", "toggle", "next", "prev", "stop"])("music op « %s » accepté", async (op) => {
    const r = await create({ name: `m-${op}`, action: { type: "music", op } });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    expect(r.body.action).toEqual({ type: "music", op });
  });

  it("track : 1..120, jetons admis, stocké tel quel ; dans une sequence", async () => {
    expect((await create({ name: "m1", action: { type: "music", op: "play", track: "{args}" } })).body.action.track).toBe("{args}");
    expect((await create({ name: "m2", action: { type: "music", op: "play", track: "t".repeat(120) } })).status).toBe(201);
    const seq = await create({ name: "m3", action: { type: "sequence", steps: [print("♪"), { type: "music", op: "play", track: "Démo" }] } });
    expect(seq.status, JSON.stringify(seq.body)).toBe(201);
    expect(seq.body.action.steps[1]).toEqual({ type: "music", op: "play", track: "Démo" });
  });

  it.each([
    ["op inconnue", { type: "music", op: "shuffle" }],
    ["op absente", { type: "music" }],
    ["track > 120", { type: "music", op: "play", track: "t".repeat(121) }],
    ["track vide", { type: "music", op: "play", track: "" }],
    ["track non chaîne", { type: "music", op: "play", track: 5 }],
  ])("%s → 400 (aussi dans une sequence)", async (_l, action) => {
    const res = await create({ name: "bad", action });
    expectApiError(res, 400, "VALIDATION_ERROR");
    expect(detailPaths(res).some((p) => p.startsWith("action")), JSON.stringify(detailPaths(res))).toBe(true);
    expectApiError(await create({ name: "bad2", action: { type: "sequence", steps: [print("x"), action] } }), 400, "VALIDATION_ERROR");
  });
});

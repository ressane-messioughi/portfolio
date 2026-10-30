import request from "supertest";
import { afterEach, describe, expect, it } from "vitest";
import { ISO_RE, buildApp, expectApiError } from "./helpers.js";

/** API v1.7 §6 quinquies — GET /api/github/profile avec githubFetch mocké (Q15). Aucun appel réseau réel. */

const USER = "ressane-messioughi";
const TOKEN = "ghp_secret_token_ne_doit_jamais_fuiter";

type Call = { url: string; headers: Record<string, string> };

const ghUser = {
  login: USER,
  name: "Ressane Messioughi",
  avatar_url: "https://avatars.githubusercontent.com/u/1?v=4",
  bio: "Développeur",
  html_url: `https://github.com/${USER}`,
  blog: "https://ressane.fr",
  location: "Lyon",
  company: null,
  followers: 12,
  following: 3,
  public_repos: 4,
  created_at: "2020-01-01T00:00:00Z",
  // champs bruts qui ne doivent PAS être renvoyés
  node_id: "MDQ6VXNlcjE=",
  email: "prive@example.com",
};
const repo = (name: string, extra: Record<string, unknown> = {}) => ({
  name,
  full_name: `${USER}/${name}`,
  description: `Dépôt ${name}`,
  html_url: `https://github.com/${USER}/${name}`,
  homepage: null,
  language: "TypeScript",
  stargazers_count: 0,
  forks_count: 0,
  topics: ["react"],
  fork: false,
  archived: false,
  pushed_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
  owner: { login: USER, id: 1 },
  ...extra,
});
const REPOS = [
  repo("forked-star", { fork: true, stargazers_count: 99 }),
  repo("old-star", { stargazers_count: 5, pushed_at: "2025-01-01T00:00:00Z" }),
  repo("new-star", { stargazers_count: 5, pushed_at: "2026-06-01T00:00:00Z" }),
  repo("top", { stargazers_count: 10 }),
];

/** Faux fetch : enregistre les appels, répond selon `mode`. */
function fakeGithub(mode: { status?: number; fail?: boolean; delayMs?: number } = {}) {
  const calls: Call[] = [];
  const state = { ...mode };
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    const headers: Record<string, string> = {};
    new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined)).forEach((v, k) => (headers[k] = v));
    calls.push({ url, headers });
    if (state.delayMs) await new Promise((r) => setTimeout(r, state.delayMs));
    if (state.fail) throw new TypeError("fetch failed (simulé)");
    const status = state.status ?? 200;
    if (status !== 200) return new Response(JSON.stringify({ message: "Not Found" }), { status, headers: { "content-type": "application/json" } });
    const body = url.includes("/repos") ? REPOS : ghUser;
    return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
  return { fetchImpl, calls, state };
}

let ctx: ReturnType<typeof buildApp>;
afterEach(() => ctx?.cleanup());

function setup(opts: { env?: Record<string, string | undefined>; gh?: ReturnType<typeof fakeGithub>; clock?: { t: number } } = {}) {
  const gh = opts.gh ?? fakeGithub();
  const clock = opts.clock ?? { t: Date.parse("2026-10-27T10:00:00Z") };
  ctx = buildApp({ env: { GITHUB_USERNAME: USER, ...opts.env }, githubFetch: gh.fetchImpl, now: () => new Date(clock.t) });
  return { gh, clock, get: () => request(ctx.app).get("/api/github/profile") };
}

describe("GET /api/github/profile — forme et appels amont", () => {
  it("200 : forme exacte (camelCase, aucun champ brut), fetchedAt ISO, stale false, Cache-Control 300", async () => {
    const { gh, get } = setup();
    const res = await get();
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(Object.keys(res.body).sort()).toEqual(["fetchedAt", "repos", "stale", "user"]);
    expect(res.body.user).toEqual({
      login: USER,
      name: "Ressane Messioughi",
      avatarUrl: ghUser.avatar_url,
      bio: "Développeur",
      htmlUrl: ghUser.html_url,
      blog: "https://ressane.fr",
      location: "Lyon",
      company: null,
      followers: 12,
      following: 3,
      publicRepos: 4,
      createdAt: "2020-01-01T00:00:00Z",
    });
    expect(Object.keys(res.body.repos[0]).sort()).toEqual(
      ["archived", "description", "fork", "forks", "fullName", "homepage", "htmlUrl", "language", "name", "pushedAt", "stars", "topics", "updatedAt"].sort(),
    );
    expect(res.body.fetchedAt).toMatch(ISO_RE);
    expect(res.body.stale).toBe(false);
    expect(String(res.headers["cache-control"])).toMatch(/public/);
    expect(String(res.headers["cache-control"])).toMatch(/max-age=300/);
    expect(JSON.stringify(res.body)).not.toContain("prive@example.com");
    expect(JSON.stringify(res.body)).not.toContain("node_id");

    const urls = gh.calls.map((c) => c.url);
    expect(urls).toContain(`https://api.github.com/users/${USER}`);
    const reposUrl = urls.find((u) => u.includes("/repos"))!;
    expect(reposUrl).toMatch(new RegExp(`^https://api\\.github\\.com/users/${USER}/repos\\?`));
    const q = new URL(reposUrl).searchParams;
    expect(q.get("per_page")).toBe("100");
    expect(q.get("sort")).toBe("pushed");
    expect(q.get("type")).toBe("owner");
  });

  it("tri des dépôts : non-forks d'abord, puis stars DESC, puis pushedAt DESC", async () => {
    const { get } = setup();
    const res = await get();
    expect(res.body.repos.map((r: { name: string }) => r.name)).toEqual(["top", "new-star", "old-star", "forked-star"]);
    expect(res.body.repos[0]).toMatchObject({ stars: 10, forks: 0, fork: false, topics: ["react"], fullName: `${USER}/top` });
  });

  it("en-têtes amont : User-Agent, Accept, X-GitHub-Api-Version ; PAS d'Authorization sans GITHUB_TOKEN", async () => {
    const { gh, get } = setup();
    await get();
    for (const c of gh.calls) {
      expect(c.headers["user-agent"]).toBe("ressane-portfolio");
      expect(c.headers.accept).toBe("application/vnd.github+json");
      expect(c.headers["x-github-api-version"]).toBe("2022-11-28");
      expect(c.headers.authorization).toBeUndefined();
    }
  });

  it("GITHUB_TOKEN configuré : Authorization: Bearer envoyé à GitHub, jamais renvoyé au client", async () => {
    const { gh, get } = setup({ env: { GITHUB_TOKEN: TOKEN } });
    const res = await get();
    expect(res.status).toBe(200);
    for (const c of gh.calls) expect(c.headers.authorization).toBe(`Bearer ${TOKEN}`);
    expect(JSON.stringify(res.body)).not.toContain(TOKEN);
    expect(JSON.stringify(res.headers)).not.toContain(TOKEN);
  });

  it("route publique : pas besoin de jeton admin", async () => {
    const { get } = setup();
    expect((await get()).status).toBe(200);
  });
});

describe("Cache 1 h, appels simultanés, stale, 502, échec mémorisé 5 min", () => {
  it("2e requête dans l'heure : servie par le cache (aucun nouvel appel amont) ; après 1 h : nouvel appel", async () => {
    const { gh, clock, get } = setup();
    await get();
    const n = gh.calls.length;
    clock.t += 59 * 60_000;
    expect((await get()).status).toBe(200);
    expect(gh.calls.length).toBe(n);
    clock.t += 2 * 60_000; // > 1 h
    expect((await get()).status).toBe(200);
    expect(gh.calls.length).toBeGreaterThan(n);
  });

  it("requêtes simultanées : un seul appel amont (promesse partagée)", async () => {
    const gh = fakeGithub({ delayMs: 50 });
    const { get } = setup({ gh });
    const results = await Promise.all([get(), get(), get(), get()]);
    for (const r of results) expect(r.status).toBe(200);
    expect(gh.calls.filter((c) => !c.url.includes("/repos"))).toHaveLength(1);
    expect(gh.calls.filter((c) => c.url.includes("/repos"))).toHaveLength(1);
  });

  it("GitHub en échec sans cache → 502 UPSTREAM_UNAVAILABLE", async () => {
    const { get } = setup({ gh: fakeGithub({ fail: true }) });
    expectApiError(await get(), 502, "UPSTREAM_UNAVAILABLE");
  });

  it("GitHub en 500 sans cache → 502", async () => {
    const { get } = setup({ gh: fakeGithub({ status: 500 }) });
    expectApiError(await get(), 502, "UPSTREAM_UNAVAILABLE");
  });

  it("cache expiré puis GitHub en échec → ancien cache servi avec stale: true", async () => {
    const gh = fakeGithub();
    const { clock, get } = setup({ gh });
    const fresh = await get();
    gh.state.fail = true;
    clock.t += 61 * 60_000;
    const res = await get();
    expect(res.status).toBe(200);
    expect(res.body.stale).toBe(true);
    expect(res.body.user.login).toBe(USER);
    expect(res.body.fetchedAt).toBe(fresh.body.fetchedAt);
  });

  it("échec mémorisé 5 min : pas de nouvel appel amont pendant 5 min, puis nouvel essai", async () => {
    const gh = fakeGithub({ fail: true });
    const { clock, get } = setup({ gh });
    expectApiError(await get(), 502, "UPSTREAM_UNAVAILABLE");
    const n = gh.calls.length;
    clock.t += 4 * 60_000;
    expectApiError(await get(), 502, "UPSTREAM_UNAVAILABLE");
    expect(gh.calls.length).toBe(n);
    gh.state.fail = false;
    clock.t += 2 * 60_000; // > 5 min après l'échec
    const ok = await get();
    expect(ok.status).toBe(200);
    expect(ok.body.stale).toBe(false);
    expect(gh.calls.length).toBeGreaterThan(n);
  });
});

describe("404", () => {
  it("GITHUB_USERNAME absent → 404, aucun appel amont", async () => {
    const gh = fakeGithub();
    const { get } = setup({ env: { GITHUB_USERNAME: undefined }, gh });
    expectApiError(await get(), 404, "NOT_FOUND");
    expect(gh.calls).toHaveLength(0);
  });

  it("utilisateur inconnu chez GitHub (404 amont) → 404 (et non 502)", async () => {
    const { get } = setup({ gh: fakeGithub({ status: 404 }) });
    expectApiError(await get(), 404, "NOT_FOUND");
  });
});

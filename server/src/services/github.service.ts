import type { Config } from "../config/env.js";
import { HttpError, notFoundError } from "../utils/HttpError.js";
import type { Logger } from "../utils/logger.js";

/** API v1.7 §6 quinquies — seuls ces champs sont renvoyés (jamais la réponse brute ni le jeton). */
export type GithubUser = {
  login: string;
  name: string | null;
  avatarUrl: string;
  bio: string | null;
  htmlUrl: string;
  blog: string | null;
  location: string | null;
  company: string | null;
  followers: number;
  following: number;
  publicRepos: number;
  createdAt: string;
};

export type GithubRepo = {
  name: string;
  fullName: string;
  description: string | null;
  htmlUrl: string;
  homepage: string | null;
  language: string | null;
  stars: number;
  forks: number;
  topics: string[];
  fork: boolean;
  archived: boolean;
  pushedAt: string | null;
  updatedAt: string;
};

export type GithubProfile = { user: GithubUser; repos: GithubRepo[]; fetchedAt: string; stale: boolean };

const API = "https://api.github.com";

type Json = Record<string, unknown>;

const str = (v: unknown): string => (typeof v === "string" ? v : "");
/** Chaîne non vide, sinon null (GitHub renvoie souvent "" pour blog/bio). */
const strOrNull = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v : null);
const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);

function toUser(u: Json): GithubUser {
  return {
    login: str(u.login),
    name: strOrNull(u.name),
    avatarUrl: str(u.avatar_url),
    bio: strOrNull(u.bio),
    htmlUrl: str(u.html_url),
    blog: strOrNull(u.blog),
    location: strOrNull(u.location),
    company: strOrNull(u.company),
    followers: num(u.followers),
    following: num(u.following),
    publicRepos: num(u.public_repos),
    createdAt: str(u.created_at),
  };
}

function toRepo(r: Json): GithubRepo {
  return {
    name: str(r.name),
    fullName: str(r.full_name),
    description: strOrNull(r.description),
    htmlUrl: str(r.html_url),
    homepage: strOrNull(r.homepage),
    language: strOrNull(r.language),
    stars: num(r.stargazers_count),
    forks: num(r.forks_count),
    topics: Array.isArray(r.topics) ? r.topics.filter((t): t is string => typeof t === "string") : [],
    fork: r.fork === true,
    archived: r.archived === true,
    pushedAt: strOrNull(r.pushed_at),
    updatedAt: str(r.updated_at),
  };
}

/** Non-forks d'abord, puis stars DESC, puis pushedAt DESC (null en dernier). */
export function sortRepos(repos: GithubRepo[]): GithubRepo[] {
  return [...repos].sort((a, b) => {
    if (a.fork !== b.fork) return a.fork ? 1 : -1;
    if (a.stars !== b.stars) return b.stars - a.stars;
    return (b.pushedAt ?? "").localeCompare(a.pushedAt ?? "");
  });
}

class UserNotFound extends Error {}

const upstreamUnavailable = (): HttpError =>
  new HttpError(502, "UPSTREAM_UNAVAILABLE", "GitHub est momentanément indisponible. Réessayez plus tard.");
const profileNotFound = (): HttpError => notFoundError("Profil GitHub introuvable.");

type CacheEntry = { user: GithubUser; repos: GithubRepo[]; fetchedAt: Date };
type Failure = { at: number; notFound: boolean };

export function createGithubService(deps: {
  config: Config["github"];
  fetch: typeof fetch;
  now?: () => Date;
  logger?: Logger;
}) {
  const { config, logger } = deps;
  const doFetch = deps.fetch;
  const now = deps.now ?? (() => new Date());

  let cache: CacheEntry | null = null;
  let failure: Failure | null = null;
  let inflight: Promise<CacheEntry> | null = null;

  const headers = (): Record<string, string> => ({
    "User-Agent": "ressane-portfolio",
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    ...(config.token ? { Authorization: `Bearer ${config.token}` } : {}),
  });

  async function getJson(path: string, signal: AbortSignal): Promise<unknown> {
    const res = await doFetch(`${API}${path}`, { headers: headers(), signal });
    if (res.status === 404) throw new UserNotFound();
    if (!res.ok) throw new Error(`GitHub a répondu ${res.status}`);
    return res.json();
  }

  async function fetchFresh(username: string): Promise<CacheEntry> {
    const signal = AbortSignal.timeout(config.timeoutMs);
    const u = encodeURIComponent(username);
    const [user, repos] = await Promise.all([
      getJson(`/users/${u}`, signal),
      getJson(`/users/${u}/repos?per_page=100&sort=pushed&type=owner`, signal),
    ]);
    if (!user || typeof user !== "object" || !Array.isArray(repos)) throw new Error("Réponse GitHub inattendue");
    return {
      user: toUser(user as Json),
      repos: sortRepos(repos.filter((r): r is Json => Boolean(r) && typeof r === "object").map(toRepo)),
      fetchedAt: now(),
    };
  }

  const toProfile = (entry: CacheEntry, stale: boolean): GithubProfile => ({
    user: entry.user,
    repos: entry.repos,
    fetchedAt: entry.fetchedAt.toISOString(),
    stale,
  });

  /** Échec (amont ou mémorisé) : ancien cache marqué stale, sinon 404 (utilisateur inconnu) ou 502. */
  function fallback(f: Failure): GithubProfile {
    if (f.notFound) throw profileNotFound();
    if (cache) return toProfile(cache, true);
    throw upstreamUnavailable();
  }

  /** Un seul appel amont à la fois : les requêtes simultanées partagent la même promesse. */
  function refresh(username: string): Promise<CacheEntry> {
    inflight ??= (async () => {
      try {
        const entry = await fetchFresh(username);
        cache = entry;
        failure = null;
        return entry;
      } catch (err) {
        const notFound = err instanceof UserNotFound;
        if (notFound) cache = null;
        failure = { at: now().getTime(), notFound };
        // Jamais le jeton ni les en-têtes : uniquement la nature de l'échec.
        logger?.warn({ username, reason: notFound ? "utilisateur inconnu" : (err as Error).message }, "échec de l'appel GitHub");
        throw err;
      } finally {
        inflight = null;
      }
    })();
    return inflight;
  }

  return {
    async getProfile(): Promise<GithubProfile> {
      const username = config.username;
      if (!username) throw profileNotFound();
      const t = now().getTime();
      if (cache && t - cache.fetchedAt.getTime() < config.cacheTtlMs) return toProfile(cache, false);
      if (failure && t - failure.at < config.errorTtlMs) return fallback(failure);
      try {
        return toProfile(await refresh(username), false);
      } catch {
        return fallback(failure ?? { at: t, notFound: false });
      }
    },
  };
}

export type GithubService = ReturnType<typeof createGithubService>;

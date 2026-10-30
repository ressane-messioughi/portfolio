import { lookup as dnsLookup } from "node:dns/promises";
import type { IncomingMessage } from "node:http";
import https from "node:https";
import { isIP } from "node:net";
import type { Logger } from "../utils/logger.js";
import { isPublicIp } from "../utils/ipRanges.js";

// API v1.9 §6 nonies — vérification d'intégrabilité d'un site dans l'iframe de Safari. Aucun proxy : seuls les
// en-têtes (et le <title>) sont lus. Protection SSRF : DNS validé, connexion épinglée sur l'IP validée.

export type BrowserCheckReason =
  | "ok"
  | "x-frame-options"
  | "frame-ancestors"
  | "self"
  | "not-https"
  | "blocked-address"
  | "too-many-redirects"
  | "http-error"
  | "timeout"
  | "unreachable";

export type BrowserCheck = {
  url: string;
  finalUrl: string;
  embeddable: boolean;
  reason: BrowserCheckReason;
  status: number | null;
  title: string | null;
};

export type BrowserNetRequest = {
  ip: string;
  host: string;
  path: string;
  method: "HEAD" | "GET";
  timeoutMs: number;
  maxBytes: number;
  /**
   * Délai global de la vérification (audit S1) : à l'échéance, la requête ET la socket doivent être détruites,
   * même si le site distant envoie ses données au compte-gouttes. Partagé par toute la chaîne de redirections.
   */
  signal?: AbortSignal;
};
export type BrowserNetResponse = { status: number; headers: Record<string, string>; body: string };

/** PLAN §7.1 : DNS + requête épinglée, injectables (tests SSRF sans réseau). */
export type BrowserNet = {
  lookup(host: string): Promise<string[]>;
  request(opts: BrowserNetRequest): Promise<BrowserNetResponse>;
};

export const BROWSER_USER_AGENT = "ressane-portfolio-browser/1.0";
export const MAX_REDIRECTS = 5;
export const TOTAL_TIMEOUT_MS = 5000;
export const MAX_BODY_BYTES = 64 * 1024;
export const CACHE_TTL_MS = 10 * 60 * 1000;
const CACHE_MAX_ENTRIES = 500;
const TITLE_MAX = 200;

const timeoutError = (): Error => Object.assign(new Error("délai dépassé"), { code: "ETIMEDOUT" });

/**
 * Réseau réel : DNS système (toutes les adresses), HTTPS vers l'IP validée avec SNI/Host = nom d'hôte.
 * `port` et `ca` ne servent qu'aux tests (serveur TLS local) ; en production : 443 et magasin système.
 */
export function createHttpsBrowserNet(options: { port?: number; ca?: string | Buffer } = {}): BrowserNet {
  const port = options.port ?? 443;
  return {
    async lookup(host) {
      const records = await dnsLookup(host, { all: true, verbatim: true });
      return records.map((r) => r.address);
    },
    request({ ip, host, path, method, timeoutMs, maxBytes, signal }) {
      return new Promise((resolve, reject) => {
        if (signal?.aborted) {
          reject(timeoutError());
          return;
        }
        let settled = false;
        let response: IncomingMessage | undefined;
        const finish = (fn: () => void) => {
          if (settled) return;
          settled = true;
          clearTimeout(hardTimer);
          signal?.removeEventListener("abort", onAbort);
          fn();
        };
        // Échéance globale : on détruit la réponse, la requête et donc la socket, sans attendre le site distant.
        const onAbort = () => {
          response?.destroy();
          req.destroy(timeoutError());
          finish(() => reject(timeoutError()));
        };
        const req = https.request(
          {
            host: ip,
            port,
            path,
            method,
            // SNI = nom d'hôte (pas d'SNI pour une IP littérale) ; certificat vérifié contre ce nom.
            ...(isIP(host) ? {} : { servername: host }),
            ...(options.ca ? { ca: options.ca } : {}),
            headers: { Host: host, "User-Agent": BROWSER_USER_AGENT, Accept: "text/html" },
            agent: false,
            timeout: timeoutMs,
          },
          (res) => {
            response = res;
            const headers: Record<string, string> = {};
            for (const [key, value] of Object.entries(res.headers)) {
              if (value !== undefined) headers[key.toLowerCase()] = Array.isArray(value) ? value.join(", ") : value;
            }
            const chunks: Buffer[] = [];
            let size = 0;
            const done = () =>
              finish(() => resolve({ status: res.statusCode ?? 0, headers, body: Buffer.concat(chunks).toString("utf8") }));
            if (method === "HEAD" || maxBytes <= 0) {
              res.resume();
              done();
              return;
            }
            res.on("data", (chunk: Buffer) => {
              const room = maxBytes - size;
              if (room > 0) chunks.push(chunk.subarray(0, room));
              size += chunk.length;
              if (size >= maxBytes) {
                res.destroy();
                done();
              }
            });
            res.on("end", done);
            res.on("error", () => done());
            // Socket fermée avant la fin (destruction, coupure) : jamais de promesse pendante.
            res.on("close", done);
          },
        );
        signal?.addEventListener("abort", onAbort, { once: true });
        // Minuteur absolu (S-12) : `timeout` d'https n'est qu'un délai d'inactivité, qu'un site qui goutte ne déclenche pas.
        const hardTimer = setTimeout(onAbort, Math.max(1, timeoutMs));
        req.on("timeout", () => req.destroy(timeoutError()));
        req.on("error", (err) => finish(() => reject(err)));
        req.end();
      });
    },
  };
}

export const realBrowserNet: BrowserNet = createHttpsBrowserNet();

class TimeoutError extends Error {}

/** Résultat d'une étape : soit une réponse, soit une décision finale. */
type Outcome = { reason: BrowserCheckReason; status: number | null };

const HTML_ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, code: string) => {
    if (code[0] === "#") {
      const n = code[1] === "x" || code[1] === "X" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : match;
    }
    return HTML_ENTITIES[code.toLowerCase()] ?? match;
  });
}

/** <title> du corps (64 Ko au plus) : texte brut, entités décodées, espaces normalisés, 200 caractères au plus. */
export function extractTitle(body: string): string | null {
  const head = Buffer.from(body, "utf8").subarray(0, MAX_BODY_BYTES).toString("utf8");
  const m = /<title[^>]*>([\s\S]*?)<\/title\s*>/i.exec(head);
  if (!m) return null;
  const text = decodeEntities(m[1]!.replace(/<[^>]*>/g, "")).replace(/\s+/g, " ").trim();
  return text === "" ? null : text.slice(0, TITLE_MAX).trim();
}

/** Directive `frame-ancestors` (première CSP qui en contient une) ; null si absente. */
function frameAncestors(csp: string | undefined): string[] | null {
  if (!csp) return null;
  for (const policy of csp.split(",")) {
    for (const directive of policy.split(";")) {
      const [name, ...values] = directive.trim().split(/\s+/);
      if (name?.toLowerCase() === "frame-ancestors") return values.map((v) => v.toLowerCase());
    }
  }
  return null;
}

/** Décision sur les en-têtes de la réponse finale (X-Frame-Options prioritaire). */
function decide(headers: Record<string, string>, portfolioOrigins: string[]): BrowserCheckReason {
  const lower: Record<string, string> = {};
  for (const [k, v] of Object.entries(headers)) lower[k.toLowerCase()] = v;
  const xfo = lower["x-frame-options"]?.trim().toUpperCase();
  if (xfo && (xfo.startsWith("DENY") || xfo.startsWith("SAMEORIGIN") || xfo.startsWith("ALLOW-FROM"))) return "x-frame-options";
  const ancestors = frameAncestors(lower["content-security-policy"]);
  if (ancestors === null) return "ok";
  const allowed = new Set(["*", "https:", ...portfolioOrigins.map((o) => o.toLowerCase())]);
  return ancestors.some((v) => allowed.has(v.replace(/\/$/, ""))) ? "ok" : "frame-ancestors";
}

/** v1.9.1 (S-16) : hôte comparé pour `self` — minuscules, point(s) final(aux) et `www.` retirés (apex ≡ www). */
export const normalizeSelfHost = (host: string): string => host.toLowerCase().replace(/\.+$/, "").replace(/^www\./, "");

/** Hôte sans crochets (IPv6 littérale). */
const bareHost = (url: URL): string => url.hostname.replace(/^\[|\]$/g, "");

/** Cible acceptable pour une requête : https, port 443 (ou absent), sans identifiants. */
const isAllowedTarget = (url: URL): boolean =>
  url.protocol === "https:" && (url.port === "" || url.port === "443") && url.username === "" && url.password === "";

/**
 * Entrée de l'API : URL normalisée (sans fragment) ou null (→ 400). Refuse aussi les IPv4 sous forme non canonique
 * (décimale, hexadécimale, octale, abrégée), que le parseur WHATWG réécrirait silencieusement.
 */
export function normalizeCheckUrl(raw: string): string | null {
  if (raw.length === 0 || raw.length > 2000) return null;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (!isAllowedTarget(url) || url.hostname === "") return null;
  const authority = /^https:\/\/([^/?#]*)/i.exec(raw.trim())?.[1];
  if (authority === undefined || authority.includes("@")) return null;
  const rawHost = authority.replace(/:443$/, "").toLowerCase();
  if (isIP(bareHost(url)) === 4 && rawHost !== url.hostname) return null;
  url.hash = "";
  return url.href;
}

export function createBrowserCheckService(deps: {
  net: BrowserNet;
  portfolioOrigins: string[];
  logger?: Logger;
  now?: () => number;
}) {
  const { net, portfolioOrigins, logger } = deps;
  const now = deps.now ?? (() => Date.now());
  const portfolioHosts = new Set(
    portfolioOrigins.flatMap((o) => {
      try {
        return [normalizeSelfHost(new URL(o).hostname)];
      } catch {
        return [];
      }
    }),
  );
  const cache = new Map<string, { at: number; result: BrowserCheck }>();

  /** Adresse épinglée pour l'hôte, ou décision de refus. Une seule résolution par hôte et par vérification. */
  async function resolveHost(host: string, deadline: Promise<never>): Promise<string | Outcome> {
    if (isIP(host)) return isPublicIp(host) ? host : { reason: "blocked-address", status: null };
    let addresses: string[];
    try {
      addresses = await Promise.race([net.lookup(host), deadline]);
    } catch (err) {
      if (err instanceof TimeoutError) throw err;
      return { reason: "unreachable", status: null };
    }
    if (addresses.length === 0) return { reason: "unreachable", status: null };
    // Une seule adresse non publique suffit à refuser.
    if (!addresses.every((ip) => isPublicIp(ip))) return { reason: "blocked-address", status: null };
    return addresses[0]!;
  }

  async function run(startUrl: string): Promise<BrowserCheck> {
    const started = now();
    // Délai global unique (audit S1) : l'abandon détruit la requête en cours et sa socket, redirections comprises.
    const controller = new AbortController();
    const deadline = new Promise<never>((_, reject) => {
      controller.signal.addEventListener("abort", () => reject(new TimeoutError()), { once: true });
    });
    deadline.catch(() => {});
    const timer = setTimeout(() => controller.abort(), TOTAL_TIMEOUT_MS);
    const remaining = () => Math.max(1, TOTAL_TIMEOUT_MS - (now() - started));

    let current = new URL(startUrl);
    const pinned = new Map<string, string>();
    const result = (outcome: Outcome, title: string | null = null): BrowserCheck => ({
      url: startUrl,
      finalUrl: current.href,
      embeddable: outcome.reason === "ok",
      reason: outcome.reason,
      status: outcome.status,
      title,
    });

    const send = async (method: "HEAD" | "GET", ip: string): Promise<BrowserNetResponse> =>
      Promise.race([
        net.request({
          ip,
          host: bareHost(current),
          path: `${current.pathname}${current.search}`,
          method,
          timeoutMs: Math.min(TOTAL_TIMEOUT_MS, remaining()),
          maxBytes: method === "GET" ? MAX_BODY_BYTES : 0,
          signal: controller.signal,
        }),
        deadline,
      ]);

    try {
      for (let redirects = 0; ; redirects++) {
        if (controller.signal.aborted) throw new TimeoutError();
        if (!isAllowedTarget(current)) return result({ reason: "not-https", status: null });
        const host = bareHost(current);
        if (portfolioHosts.has(normalizeSelfHost(host))) return result({ reason: "self", status: null });

        let ip = pinned.get(host);
        if (ip === undefined) {
          const resolved = await resolveHost(host, deadline);
          if (typeof resolved !== "string") return result(resolved);
          ip = resolved;
          pinned.set(host, ip);
        }

        // HEAD, puis GET si HEAD échoue ou renvoie 405/501.
        let response: BrowserNetResponse | null = null;
        let method: "HEAD" | "GET" = "HEAD";
        try {
          response = await send("HEAD", ip);
        } catch (err) {
          if (err instanceof TimeoutError || (err as { code?: string }).code === "ETIMEDOUT") throw new TimeoutError();
          response = null;
        }
        if (response === null || response.status === 405 || response.status === 501) {
          method = "GET";
          try {
            response = await send("GET", ip);
          } catch (err) {
            if (err instanceof TimeoutError || (err as { code?: string }).code === "ETIMEDOUT") throw new TimeoutError();
            return result({ reason: "unreachable", status: null });
          }
        }

        const headers: Record<string, string> = {};
        for (const [k, v] of Object.entries(response.headers)) headers[k.toLowerCase()] = v;
        const status = response.status;

        if (status >= 300 && status < 400 && headers.location) {
          if (redirects >= MAX_REDIRECTS) return result({ reason: "too-many-redirects", status });
          let next: URL;
          try {
            next = new URL(headers.location, current);
          } catch {
            return result({ reason: "unreachable", status });
          }
          next.hash = "";
          current = next;
          continue;
        }

        const title = method === "GET" ? extractTitle(response.body) : null;
        if (status < 200 || status >= 300) return result({ reason: "http-error", status }, title);
        return result({ reason: decide(headers, portfolioOrigins), status }, title);
      }
    } catch (err) {
      if (err instanceof TimeoutError) return result({ reason: "timeout", status: null });
      logger?.warn({ err: (err as Error).message }, "browser/check : erreur inattendue");
      return result({ reason: "unreachable", status: null });
    } finally {
      clearTimeout(timer);
      // Toute requête encore en vol (ex. réponse obtenue par une autre voie) est abandonnée.
      if (!controller.signal.aborted) controller.abort();
    }
  }

  return {
    /** `url` déjà normalisée par `normalizeCheckUrl`. Résultat mis en cache 10 min (tous résultats). */
    async check(url: string): Promise<BrowserCheck> {
      const hit = cache.get(url);
      if (hit && now() - hit.at < CACHE_TTL_MS) return hit.result;
      const result = await run(url);
      if (cache.size >= CACHE_MAX_ENTRIES) {
        for (const [key, entry] of cache) if (now() - entry.at >= CACHE_TTL_MS) cache.delete(key);
        if (cache.size >= CACHE_MAX_ENTRIES) cache.delete(cache.keys().next().value!);
      }
      cache.set(url, { at: now(), result });
      return result;
    },
  };
}

export type BrowserCheckService = ReturnType<typeof createBrowserCheckService>;

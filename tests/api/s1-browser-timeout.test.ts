import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import https from "node:https";
import type { AddressInfo, Socket } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import {
  TOTAL_TIMEOUT_MS,
  createBrowserCheckService,
  createHttpsBrowserNet,
  type BrowserNet,
  type BrowserNetRequest,
} from "../../server/src/services/browserCheck.service.js";

/** Audit S1 n° 1 — délai global de /api/browser/check : requête et socket détruites à l'échéance. */

const PUBLIC_IP = "93.184.216.34";
const ORIGINS = ["https://ressane.fr"];

describe("S1 — délai global (réseau simulé)", () => {
  afterEach(() => vi.useRealTimers());

  /** Requête qui ne répond jamais, mais honore le signal comme le réseau réel. */
  const hanging = (seen: BrowserNetRequest[]) => (r: BrowserNetRequest) =>
    new Promise<never>((_, reject) => {
      seen.push(r);
      r.signal?.addEventListener("abort", () => reject(Object.assign(new Error("délai"), { code: "ETIMEDOUT" })));
    });

  it("transmet un signal et l'abandonne à 5 s : reason timeout", async () => {
    vi.useFakeTimers();
    const seen: BrowserNetRequest[] = [];
    const net: BrowserNet = { lookup: async () => [PUBLIC_IP], request: hanging(seen) };
    const service = createBrowserCheckService({ net, portfolioOrigins: ORIGINS });
    const pending = service.check("https://lent.example/");
    await vi.advanceTimersByTimeAsync(TOTAL_TIMEOUT_MS - 1);
    expect(seen).toHaveLength(1);
    expect(seen[0]!.signal?.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    const result = await pending;
    expect(result.reason).toBe("timeout");
    expect(seen[0]!.signal?.aborted).toBe(true);
    expect(seen).toHaveLength(1); // aucun GET de repli lancé après l'échéance
  });

  it("le délai couvre toute la chaîne de redirections (pas 5 s par saut)", async () => {
    vi.useFakeTimers();
    const seen: BrowserNetRequest[] = [];
    const hang = hanging(seen);
    const net: BrowserNet = {
      lookup: async () => [PUBLIC_IP],
      async request(r) {
        if (r.host === "a.example") {
          seen.push(r);
          await new Promise((resolve) => setTimeout(resolve, 3000));
          return { status: 301, headers: { location: "https://b.example/" }, body: "" };
        }
        return hang(r);
      },
    };
    const service = createBrowserCheckService({ net, portfolioOrigins: ORIGINS });
    const pending = service.check("https://a.example/");
    await vi.advanceTimersByTimeAsync(3000);
    expect(seen.map((r) => r.host)).toEqual(["a.example", "b.example"]);
    expect(seen[1]!.timeoutMs).toBeLessThanOrEqual(2000);
    await vi.advanceTimersByTimeAsync(2000);
    const result = await pending;
    expect(result.reason).toBe("timeout");
    expect(result.finalUrl).toBe("https://b.example/");
    expect(seen[0]!.signal).toBe(seen[1]!.signal); // un seul signal pour toute la chaîne
    expect(seen[1]!.signal?.aborted).toBe(true);
  });
});

describe("S1 — délai global (vraie socket TLS, site au compte-gouttes)", () => {
  let dir: string;
  let server: https.Server;
  let port: number;
  let ca: Buffer;
  const sockets = new Set<Socket>();
  const closedAt: number[] = [];

  beforeAll(async () => {
    dir = mkdtempSync(path.join(tmpdir(), "s1-tls-"));
    execFileSync("openssl", [
      "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "1", "-subj", "/CN=lent.example",
      "-addext", "subjectAltName=DNS:lent.example",
      "-keyout", path.join(dir, "key.pem"), "-out", path.join(dir, "cert.pem"),
    ], { stdio: "ignore" });
    ca = readFileSync(path.join(dir, "cert.pem"));
    server = https.createServer({ key: readFileSync(path.join(dir, "key.pem")), cert: ca }, (req, res) => {
      if (req.method === "HEAD") {
        res.writeHead(405).end();
        return;
      }
      // GET : en-têtes envoyés, puis 1 octet toutes les 100 ms, sans jamais finir.
      res.writeHead(200, { "content-type": "text/html" });
      const tick = setInterval(() => res.write("."), 100);
      res.on("close", () => clearInterval(tick));
    });
    server.on("secureConnection", (socket: Socket) => {
      sockets.add(socket);
      socket.on("close", () => {
        sockets.delete(socket);
        closedAt.push(Date.now());
      });
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    port = (server.address() as AddressInfo).port;
  });

  afterAll(async () => {
    for (const s of sockets) s.destroy();
    await new Promise((resolve) => server.close(resolve));
    rmSync(dir, { recursive: true, force: true });
  });

  it("à 5 s : reason timeout ET socket fermée côté serveur distant", async () => {
    const real = createHttpsBrowserNet({ port, ca });
    // DNS public simulé ; la connexion part vers le serveur local (l'anti-SSRF refuserait 127.0.0.1).
    const net: BrowserNet = {
      lookup: async () => [PUBLIC_IP],
      request: (r) => real.request({ ...r, ip: "127.0.0.1" }),
    };
    const service = createBrowserCheckService({ net, portfolioOrigins: ORIGINS });
    const started = Date.now();
    const result = await service.check("https://lent.example/");
    const elapsed = Date.now() - started;
    expect(result.reason).toBe("timeout");
    expect(elapsed).toBeGreaterThanOrEqual(TOTAL_TIMEOUT_MS - 50);
    expect(elapsed).toBeLessThan(TOTAL_TIMEOUT_MS + 1000);
    // Le serveur voit la socket fermée peu après l'échéance (avant : restait ouverte indéfiniment).
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(sockets.size).toBe(0);
    expect(closedAt.at(-1)! - started).toBeLessThan(TOTAL_TIMEOUT_MS + 500);
  });

  it("minuteur absolu de la requête (sans signal) : site qui goutte coupé à timeoutMs, socket fermée", async () => {
    const real = createHttpsBrowserNet({ port, ca });
    const started = Date.now();
    await expect(
      real.request({ ip: "127.0.0.1", host: "lent.example", path: "/", method: "GET", timeoutMs: 600, maxBytes: 1024 * 1024 }),
    ).rejects.toMatchObject({ code: "ETIMEDOUT" });
    expect(Date.now() - started).toBeLessThan(1500);
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(sockets.size).toBe(0);
  });

  it("signal déjà abandonné : rejet immédiat, aucune connexion", async () => {
    const real = createHttpsBrowserNet({ port, ca });
    const controller = new AbortController();
    controller.abort();
    const before = closedAt.length + sockets.size;
    await expect(
      real.request({ ip: "127.0.0.1", host: "lent.example", path: "/", method: "GET", timeoutMs: 5000, maxBytes: 1024, signal: controller.signal }),
    ).rejects.toMatchObject({ code: "ETIMEDOUT" });
    expect(closedAt.length + sockets.size).toBe(before);
  });
});

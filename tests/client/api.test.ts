import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, apiFetch, buildUrl } from "@/lib/api";
import { useAuthStore } from "@/store/auth";

type FetchArgs = [string, RequestInit];

function mockFetch(status: number, body?: unknown, raw?: string) {
  const text = raw ?? (body === undefined ? "" : JSON.stringify(body));
  const fn = vi.fn(async (..._args: FetchArgs) => new Response(status === 204 ? null : text, { status }));
  vi.stubGlobal("fetch", fn);
  return fn;
}

function headersOf(fn: ReturnType<typeof mockFetch>): Headers {
  return new Headers(fn.mock.calls[0][1].headers);
}

beforeEach(() => {
  useAuthStore.setState({ token: null, expiresAt: null, email: null, lastLogoutReason: null });
});

describe("apiFetch", () => {
  it("préfixe le chemin (VITE_API_URL vide → même origine) et sérialise la query", async () => {
    const fn = mockFetch(200, { ok: 1 });
    await apiFetch("/api/blog/posts", { query: { page: 2, tag: "react", q: undefined, featured: true } });
    expect(fn.mock.calls[0][0]).toBe("/api/blog/posts?page=2&tag=react&featured=true");
    expect(buildUrl("/api/x")).toBe("/api/x");
  });

  it("renvoie le JSON parsé", async () => {
    mockFetch(200, { items: [1, 2] });
    await expect(apiFetch<{ items: number[] }>("/api/projects")).resolves.toEqual({ items: [1, 2] });
  });

  it("sérialise un corps objet en JSON avec Content-Type", async () => {
    const fn = mockFetch(201, { ok: true });
    await apiFetch("/api/contact", { method: "POST", body: { a: 1 } });
    expect(fn.mock.calls[0][1].body).toBe('{"a":1}');
    expect(headersOf(fn).get("Content-Type")).toBe("application/json");
  });

  it("envoie FormData tel quel, sans Content-Type forcé", async () => {
    const fn = mockFetch(201, {});
    const form = new FormData();
    form.append("file", new Blob(["x"]), "a.png");
    await apiFetch("/api/uploads", { method: "POST", body: form });
    expect(fn.mock.calls[0][1].body).toBe(form);
    expect(headersOf(fn).get("Content-Type")).toBeNull();
  });

  it("ajoute Authorization si un jeton existe ; auth:false l'omet", async () => {
    useAuthStore.setState({ token: "tok123" });
    const fn = mockFetch(200, {});
    await apiFetch("/api/auth/me");
    expect(headersOf(fn).get("Authorization")).toBe("Bearer tok123");

    const fn2 = mockFetch(200, {});
    await apiFetch("/api/projects", { auth: false });
    expect(new Headers(fn2.mock.calls[0][1].headers).get("Authorization")).toBeNull();
  });

  it("204 → undefined", async () => {
    mockFetch(204);
    await expect(apiFetch("/api/projects/1", { method: "DELETE" })).resolves.toBeUndefined();
  });

  it("réponse non-OK → ApiError avec status, code, message, details", async () => {
    mockFetch(400, {
      error: { code: "VALIDATION_ERROR", message: "Données invalides.", details: [{ path: "email", message: "E-mail invalide" }] },
    });
    const err = await apiFetch("/api/contact").catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({
      status: 400,
      code: "VALIDATION_ERROR",
      message: "Données invalides.",
      details: [{ path: "email", message: "E-mail invalide" }],
    });
  });

  it("corps d'erreur non JSON → ApiError avec code de repli", async () => {
    mockFetch(502, undefined, "<html>Bad gateway</html>");
    await expect(apiFetch("/api/x")).rejects.toMatchObject({ status: 502, code: "INTERNAL_ERROR" });
  });

  it("erreur réseau → ApiError status 0 NETWORK_ERROR", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => {
      throw new TypeError("Failed to fetch");
    }));
    await expect(apiFetch("/api/x")).rejects.toMatchObject({ status: 0, code: "NETWORK_ERROR" });
  });

  it("annulation → ApiError ABORTED", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init: RequestInit) => {
        if (init.signal?.aborted) throw new DOMException("aborted", "AbortError");
        return new Response("{}");
      }),
    );
    const ctrl = new AbortController();
    ctrl.abort();
    await expect(apiFetch("/api/x", { signal: ctrl.signal })).rejects.toMatchObject({ status: 0, code: "ABORTED" });
  });

  it("401 d'une requête authentifiée → logout() puis throw", async () => {
    useAuthStore.setState({ token: "expire", expiresAt: "2099-01-01T00:00:00.000Z", email: "a@b.fr" });
    mockFetch(401, { error: { code: "UNAUTHORIZED", message: "Session expirée." } });
    await expect(apiFetch("/api/auth/me")).rejects.toMatchObject({ status: 401, code: "UNAUTHORIZED" });
    expect(useAuthStore.getState().token).toBeNull();
  });

  it("401 sans jeton (login raté) → pas de logout parasite", async () => {
    const logout = vi.spyOn(useAuthStore.getState(), "logout");
    mockFetch(401, { error: { code: "INVALID_CREDENTIALS", message: "Identifiants incorrects." } });
    await expect(apiFetch("/api/auth/login", { method: "POST", body: {} })).rejects.toMatchObject({
      code: "INVALID_CREDENTIALS",
    });
    expect(logout).not.toHaveBeenCalled();
  });
});

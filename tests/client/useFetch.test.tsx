import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useFetch } from "@/hooks/useFetch";
import { useAuthStore } from "@/store/auth";

type Pending = { url: string; signal: AbortSignal; resolve: (r: Response) => void };

/** fetch contrôlé à la main : chaque appel reste en attente jusqu'à `respond`. */
function controlledFetch() {
  const calls: Pending[] = [];
  const fn = vi.fn(
    (url: string, init: RequestInit) =>
      new Promise<Response>((resolve, reject) => {
        const signal = init.signal as AbortSignal;
        signal.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
        calls.push({ url, signal, resolve });
      }),
  );
  vi.stubGlobal("fetch", fn);
  return {
    calls,
    respond(i: number, status: number, body: unknown) {
      calls[i].resolve(new Response(JSON.stringify(body), { status }));
    },
  };
}

beforeEach(() => {
  useAuthStore.setState({ token: null, expiresAt: null, email: null, lastLogoutReason: null });
});

describe("useFetch", () => {
  it("loading → data", async () => {
    const f = controlledFetch();
    const { result } = renderHook(() => useFetch<{ items: number[] }>("/api/projects"));
    expect(result.current).toMatchObject({ loading: true, data: null, error: null });
    await waitFor(() => expect(f.calls).toHaveLength(1));
    await act(async () => f.respond(0, 200, { items: [1] }));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.data).toEqual({ items: [1] });
    expect(result.current.error).toBeNull();
  });

  it("erreur API exposée dans error (ApiError)", async () => {
    const f = controlledFetch();
    const { result } = renderHook(() => useFetch("/api/projects/x"));
    await waitFor(() => expect(f.calls).toHaveLength(1));
    await act(async () => f.respond(0, 404, { error: { code: "NOT_FOUND", message: "Introuvable." } }));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.error).toMatchObject({ status: 404, code: "NOT_FOUND", message: "Introuvable." });
    expect(result.current.data).toBeNull();
  });

  it("path null → aucun appel, pas de chargement", async () => {
    const f = controlledFetch();
    const { result } = renderHook(() => useFetch(null));
    expect(result.current).toMatchObject({ loading: false, data: null, error: null });
    await new Promise((r) => setTimeout(r, 10));
    expect(f.calls).toHaveLength(0);
  });

  it("refetch relance la requête et met à jour les données", async () => {
    const f = controlledFetch();
    const { result } = renderHook(() => useFetch<number>("/api/x"));
    await waitFor(() => expect(f.calls).toHaveLength(1));
    await act(async () => f.respond(0, 200, 1));
    await waitFor(() => expect(result.current.data).toBe(1));
    let p: Promise<void> = Promise.resolve();
    act(() => {
      p = result.current.refetch();
    });
    await waitFor(() => expect(f.calls).toHaveLength(2));
    await act(async () => {
      f.respond(1, 200, 2);
      await p;
    });
    expect(result.current.data).toBe(2);
  });

  it("annule la requête au démontage, sans erreur exposée", async () => {
    const f = controlledFetch();
    const consoleError = vi.spyOn(console, "error");
    const { result, unmount } = renderHook(() => useFetch("/api/x"));
    await waitFor(() => expect(f.calls).toHaveLength(1));
    unmount();
    expect(f.calls[0].signal.aborted).toBe(true);
    expect(result.current.error).toBeNull();
    await new Promise((r) => setTimeout(r, 10));
    expect(consoleError).not.toHaveBeenCalled();
  });

  it("annule la requête précédente quand path change ; ABORTED jamais exposé", async () => {
    const f = controlledFetch();
    const { result, rerender } = renderHook(({ path }) => useFetch<string>(path), {
      initialProps: { path: "/api/a" },
    });
    await waitFor(() => expect(f.calls).toHaveLength(1));
    rerender({ path: "/api/b" });
    await waitFor(() => expect(f.calls).toHaveLength(2));
    expect(f.calls[0].signal.aborted).toBe(true);
    expect(f.calls[1].url).toBe("/api/b");
    await act(async () => f.respond(1, 200, "b"));
    await waitFor(() => expect(result.current.data).toBe("b"));
    expect(result.current.error).toBeNull();
  });

  it("annule et relance quand query change", async () => {
    const f = controlledFetch();
    const { rerender } = renderHook(({ page }) => useFetch("/api/blog/posts", { query: { page } }), {
      initialProps: { page: 1 },
    });
    await waitFor(() => expect(f.calls).toHaveLength(1));
    rerender({ page: 2 });
    await waitFor(() => expect(f.calls).toHaveLength(2));
    expect(f.calls[0].signal.aborted).toBe(true);
    expect(f.calls[1].url).toBe("/api/blog/posts?page=2");
  });

  it("annule et relance quand deps change", async () => {
    const f = controlledFetch();
    const { rerender } = renderHook(({ v }) => useFetch("/api/x", { deps: [v] }), { initialProps: { v: 1 } });
    await waitFor(() => expect(f.calls).toHaveLength(1));
    rerender({ v: 2 });
    await waitFor(() => expect(f.calls).toHaveLength(2));
    expect(f.calls[0].signal.aborted).toBe(true);
  });
});

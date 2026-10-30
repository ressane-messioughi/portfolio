import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ApiError, apiFetch, toApiError, type ApiOptions } from "@/lib/api";

export type UseFetchOptions = ApiOptions & { deps?: unknown[] };

export type UseFetchResult<T> = {
  data: T | null;
  loading: boolean;
  error: ApiError | null;
  refetch: () => Promise<void>;
};

type State<T> = { key: string | null; data: T | null; loading: boolean; error: ApiError | null };

/**
 * Charge `path` via apiFetch. `path = null` : ne rien charger.
 * Nouvel AbortController à chaque chargement ; abort au démontage et quand path/query/deps changent.
 * Une erreur ABORTED n'est jamais exposée. `refetch` conserve les données affichées pendant le rechargement.
 */
export function useFetch<T>(path: string | null, options: UseFetchOptions = {}): UseFetchResult<T> {
  const { deps = [], query, ...requestOptions } = options;
  const queryKey = JSON.stringify(query ?? null);
  const depsKey = JSON.stringify(deps);
  const key = path === null ? null : `${path}|${queryKey}|${depsKey}`;

  const [state, setState] = useState<State<T>>({ key, data: null, loading: path !== null, error: null });
  const controllerRef = useRef<AbortController | null>(null);
  const requestRef = useRef(requestOptions);
  useLayoutEffect(() => {
    requestRef.current = requestOptions;
  });

  /** `markLoading` : passer en chargement immédiatement (refetch) ; au montage, l'état est déduit de la clé. */
  const load = useCallback(
    async (markLoading: boolean): Promise<void> => {
      controllerRef.current?.abort();
      controllerRef.current = null;
      if (path === null) return;
      const controller = new AbortController();
      controllerRef.current = controller;
      if (markLoading) {
        setState((prev) => ({ key, data: prev.key === key ? prev.data : null, loading: true, error: null }));
      }
      try {
        const data = await apiFetch<T>(path, {
          ...requestRef.current,
          query: JSON.parse(queryKey) as ApiOptions["query"],
          signal: controller.signal,
        });
        if (!controller.signal.aborted) setState({ key, data, loading: false, error: null });
      } catch (err) {
        const apiError = toApiError(err);
        if (controller.signal.aborted || apiError.code === "ABORTED") return;
        setState((prev) => ({ key, data: prev.key === key ? prev.data : null, loading: false, error: apiError }));
      }
    },
    [path, queryKey, key],
  );

  useEffect(() => {
    // Chargement de données : en mode markLoading=false, setState n'est appelé qu'après la réponse.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load(false);
    return () => controllerRef.current?.abort();
  }, [load]);

  const refetch = useCallback(() => load(true), [load]);

  // Tant que la réponse pour la clé courante n'est pas arrivée : pas de données, chargement en cours.
  const current = state.key === key;
  return {
    data: current ? state.data : null,
    loading: path !== null && (current ? state.loading : true),
    error: current ? state.error : null,
    refetch,
  };
}

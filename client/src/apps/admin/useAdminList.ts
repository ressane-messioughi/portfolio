import { useState } from "react";
import type { ItemsResponse } from "@/api/types";
import { useFetch } from "@/hooks/useFetch";
import { toApiError } from "@/lib/api";
import { toast } from "@/store/toasts";

/**
 * Liste d'administration (v1.11) : lecture `status=all`, mutation avec toast et erreurs de champ par `path`,
 * rechargement après chaque écriture.
 */
export function useAdminList<T>(path: string, query: Record<string, string> = { status: "all" }) {
  const list = useFetch<ItemsResponse<T>>(path, { query });
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const run = async <R>(action: () => Promise<R>, success?: string): Promise<R | null> => {
    setBusy(true);
    setErrors({});
    try {
      const result = await action();
      if (success) toast.success(success);
      await list.refetch();
      return result;
    } catch (err) {
      const error = toApiError(err);
      if (error.details?.length) setErrors(Object.fromEntries(error.details.map((d) => [d.path, d.message])));
      toast.error("Action impossible", error.details?.[0]?.message ?? error.message);
      return null;
    } finally {
      setBusy(false);
    }
  };

  return {
    items: list.data?.items ?? [],
    loading: list.loading,
    error: list.error,
    refetch: list.refetch,
    run,
    busy,
    errors,
    setErrors,
  };
}

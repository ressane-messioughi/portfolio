import { useEffect } from "react";
import { fetchMe } from "@/api/auth";
import { useAuthStore } from "@/store/auth";
import { toast } from "@/store/toasts";
import { useWindowsStore } from "@/store/windows";

/**
 * - Valide le jeton stocké au démarrage (GET /api/auth/me ; un 401 déconnecte via apiFetch).
 * - Déconnecte à l'expiration du jeton.
 * - À la déconnexion : ferme l'Admin ; si la session a expiré, affiche « Session expirée ».
 */
export function useSessionWatcher(): void {
  useEffect(() => {
    const controller = new AbortController();
    if (useAuthStore.getState().token) {
      const validate = async () => {
        try {
          await fetchMe(controller.signal);
        } catch {
          // 401 → logout() déjà fait par apiFetch ; erreur réseau → on garde la session.
        }
      };
      void validate();
    }
    return () => controller.abort();
  }, []);

  const token = useAuthStore((s) => s.token);
  const expiresAt = useAuthStore((s) => s.expiresAt);

  useEffect(() => {
    if (!token || !expiresAt) return;
    const delay = Date.parse(expiresAt) - Date.now();
    if (!Number.isFinite(delay)) return;
    // setTimeout est borné à ~24,8 jours ; au-delà, inutile de programmer.
    if (delay > 2_000_000_000) return;
    const id = window.setTimeout(() => useAuthStore.getState().logout("expired"), Math.max(0, delay));
    return () => window.clearTimeout(id);
  }, [token, expiresAt]);

  useEffect(
    () =>
      useAuthStore.subscribe((state, prev) => {
        if (prev.token && !state.token) {
          useWindowsStore.getState().closeApp("admin");
          if (state.lastLogoutReason === "expired") {
            toast.error("Session expirée", "Reconnectez-vous pour accéder aux Réglages.");
          } else {
            toast.info("Déconnecté", "À bientôt !");
          }
        }
      }),
    [],
  );
}

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

export type LogoutReason = "manual" | "expired";

type Session = { token: string; expiresAt: string; email: string | null };

type AuthState = {
  token: string | null;
  expiresAt: string | null;
  email: string | null;
  /** Raison de la dernière déconnexion (affichage d'une notification). */
  lastLogoutReason: LogoutReason | null;
  setSession: (session: Session) => void;
  setEmail: (email: string) => void;
  logout: (reason?: LogoutReason) => void;
};

function isExpired(expiresAt: string | null): boolean {
  if (!expiresAt) return false;
  const time = Date.parse(expiresAt);
  return Number.isFinite(time) && time <= Date.now();
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      token: null,
      expiresAt: null,
      email: null,
      lastLogoutReason: null,
      setSession: ({ token, expiresAt, email }) => set({ token, expiresAt, email, lastLogoutReason: null }),
      setEmail: (email) => set({ email }),
      logout: (reason = "manual") => {
        if (!get().token) return;
        set({ token: null, expiresAt: null, email: null, lastLogoutReason: reason });
      },
    }),
    {
      name: "ressane-portfolio-auth",
      storage: createJSONStorage(() => localStorage),
      partialize: ({ token, expiresAt, email }) => ({ token, expiresAt, email }),
      onRehydrateStorage: () => (state) => {
        // Un jeton déjà expiré au chargement est oublié silencieusement.
        if (state && isExpired(state.expiresAt)) {
          state.token = null;
          state.expiresAt = null;
          state.email = null;
        }
      },
    },
  ),
);

export const useIsAuthenticated = (): boolean => useAuthStore((s) => s.token !== null);

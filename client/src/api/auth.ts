import { apiFetch } from "@/lib/api";
import { useAuthStore } from "@/store/auth";
import type {
  AccountChangeInput,
  LoginInput,
  LoginResponse,
  MeResponse,
  PasswordChangeInput,
  SessionResponse,
} from "./types";

export async function login(input: LoginInput): Promise<LoginResponse> {
  const result = await apiFetch<LoginResponse>("/api/auth/login", { method: "POST", body: input, auth: false });
  useAuthStore.getState().setSession({ token: result.token, expiresAt: result.expiresAt, email: input.email });
  return result;
}

/** Valide le jeton stocké (un 401 déclenche la déconnexion dans apiFetch). */
export async function fetchMe(signal?: AbortSignal): Promise<MeResponse> {
  const me = await apiFetch<MeResponse>("/api/auth/me", { signal });
  useAuthStore.getState().setEmail(me.email);
  return me;
}

/**
 * Déconnexion (audit S-03) : la session locale est fermée tout de suite, puis le jeton est révoqué côté serveur
 * (`POST /api/auth/logout`, 204). Un échec réseau ne bloque rien : le jeton local est déjà effacé.
 */
export function logout(): void {
  const token = useAuthStore.getState().token;
  useAuthStore.getState().logout("manual");
  if (token) void revoke(token);
}

async function revoke(token: string): Promise<void> {
  try {
    await apiFetch<void>("/api/auth/logout", {
      method: "POST",
      auth: false,
      headers: { Authorization: `Bearer ${token}` },
      keepalive: true,
    });
  } catch {
    // Hors ligne ou jeton déjà expiré : il expirera de lui-même côté serveur.
  }
}

/** Remplace le jeton courant par celui renvoyé après un changement de compte (les autres sessions expirent). */
function storeSession(session: SessionResponse): SessionResponse {
  useAuthStore.getState().setSession(session);
  return session;
}

export async function changePassword(input: PasswordChangeInput): Promise<SessionResponse> {
  return storeSession(await apiFetch<SessionResponse>("/api/auth/password", { method: "PATCH", body: input }));
}

export async function changeAccountEmail(input: AccountChangeInput): Promise<SessionResponse> {
  return storeSession(await apiFetch<SessionResponse>("/api/auth/account", { method: "PATCH", body: input }));
}

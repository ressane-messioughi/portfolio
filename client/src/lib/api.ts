// SEUL module autorisé à appeler fetch() (règle vérifiée par la QA).
import type { ApiErrorBody, ErrorCode, UploadResult, ValidationDetail } from "@/api/types";
import { useAuthStore } from "@/store/auth";

const BASE_URL = (import.meta.env.VITE_API_URL ?? "").replace(/\/+$/, "");

export type ApiErrorCode = ErrorCode | "NETWORK_ERROR" | "ABORTED";

export class ApiError extends Error {
  /** 0 = erreur réseau ou requête annulée. */
  readonly status: number;
  readonly code: ApiErrorCode;
  readonly details?: ValidationDetail[];

  constructor(status: number, code: ApiErrorCode, message: string, details?: ValidationDetail[]) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export type QueryParams = Record<string, string | number | boolean | undefined>;

export type ApiOptions = Omit<RequestInit, "body"> & {
  /** Sérialisé en JSON, sauf FormData et Blob (binaire, type du Blob) envoyés tels quels. */
  body?: unknown;
  query?: QueryParams;
  /** Défaut true : ajoute Authorization si un jeton existe. */
  auth?: boolean;
};

const FALLBACK_MESSAGES: Record<number, { code: ErrorCode; message: string }> = {
  400: { code: "VALIDATION_ERROR", message: "La requête est invalide." },
  401: { code: "UNAUTHORIZED", message: "Session expirée, veuillez vous reconnecter." },
  404: { code: "NOT_FOUND", message: "Ressource introuvable." },
  413: { code: "PAYLOAD_TOO_LARGE", message: "Le fichier ou le contenu envoyé est trop volumineux." },
  415: { code: "UNSUPPORTED_MEDIA_TYPE", message: "Ce type de fichier n'est pas accepté." },
  429: { code: "RATE_LIMITED", message: "Trop de requêtes, réessayez dans quelques minutes." },
};

export function buildUrl(path: string, query?: QueryParams): string {
  const url = `${BASE_URL}${path}`;
  if (!query) return url;
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === "") continue;
    params.set(key, String(value));
  }
  const search = params.toString();
  return search ? `${url}?${search}` : url;
}

/** URL utilisable dans un <img> : préfixe les chemins /uploads par VITE_API_URL si l'API est ailleurs. */
export function assetUrl(src: string): string {
  return src.startsWith("/uploads/") ? `${BASE_URL}${src}` : src;
}

function isAbortError(err: unknown): boolean {
  return err instanceof DOMException && err.name === "AbortError";
}

function abortedError(): ApiError {
  return new ApiError(0, "ABORTED", "Requête annulée.");
}

function networkError(): ApiError {
  return new ApiError(0, "NETWORK_ERROR", "Impossible de joindre le serveur. Vérifiez votre connexion.");
}

function isErrorBody(value: unknown): value is ApiErrorBody {
  if (typeof value !== "object" || value === null || !("error" in value)) return false;
  const error = (value as { error: unknown }).error;
  return typeof error === "object" && error !== null && "code" in error && "message" in error;
}

function errorFromBody(status: number, text: string): ApiError {
  try {
    const parsed: unknown = JSON.parse(text);
    if (isErrorBody(parsed)) {
      return new ApiError(status, parsed.error.code, parsed.error.message, parsed.error.details);
    }
  } catch {
    // Corps non JSON (proxy, page HTML…) : message générique ci-dessous.
  }
  const fallback = FALLBACK_MESSAGES[status] ?? {
    code: "INTERNAL_ERROR" as const,
    message: "Une erreur inattendue est survenue.",
  };
  return new ApiError(status, fallback.code, fallback.message);
}

function handleUnauthorized(status: number, sentToken: string | null): void {
  if (status === 401 && sentToken) useAuthStore.getState().logout("expired");
}

export async function apiFetch<T>(path: string, options: ApiOptions = {}): Promise<T> {
  const { body, query, auth = true, headers, ...init } = options;

  const requestHeaders = new Headers(headers);
  if (!requestHeaders.has("Accept")) requestHeaders.set("Accept", "application/json");

  let payload: BodyInit | undefined;
  if (body instanceof FormData) {
    payload = body;
  } else if (body instanceof Blob) {
    if (body.type) requestHeaders.set("Content-Type", body.type);
    payload = body;
  } else if (body !== undefined) {
    requestHeaders.set("Content-Type", "application/json");
    payload = JSON.stringify(body);
  }

  const token = auth ? useAuthStore.getState().token : null;
  if (token) requestHeaders.set("Authorization", `Bearer ${token}`);

  let response: Response;
  let text: string;
  try {
    response = await fetch(buildUrl(path, query), { ...init, headers: requestHeaders, body: payload });
    text = response.status === 204 ? "" : await response.text();
  } catch (err) {
    if (isAbortError(err) || init.signal?.aborted) throw abortedError();
    throw networkError();
  }

  if (!response.ok) {
    handleUnauthorized(response.status, token);
    throw errorFromBody(response.status, text);
  }

  if (!text) return undefined as T;
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new ApiError(response.status, "INTERNAL_ERROR", "Réponse invalide du serveur.");
  }
}

/** Téléchargement authentifié d'un fichier non JSON (export CSV de l'admin). Mêmes erreurs qu'`apiFetch`. */
export async function apiDownload(path: string, query?: QueryParams): Promise<Blob> {
  const token = useAuthStore.getState().token;
  const headers = new Headers();
  if (token) headers.set("Authorization", `Bearer ${token}`);
  let response: Response;
  try {
    response = await fetch(buildUrl(path, query), { headers });
  } catch {
    throw networkError();
  }
  if (!response.ok) {
    handleUnauthorized(response.status, token);
    throw errorFromBody(response.status, await response.text());
  }
  return response.blob();
}

export type UploadOptions = {
  signal?: AbortSignal;
  /** Progression de 0 à 1 (nécessite XMLHttpRequest : fetch ne la fournit pas en envoi). */
  onProgress?: (progress: number) => void;
};

/** POST /api/uploads en multipart (champ `file`). */
export async function apiUpload(file: File, signalOrOptions?: AbortSignal | UploadOptions): Promise<UploadResult> {
  const options: UploadOptions =
    signalOrOptions instanceof AbortSignal ? { signal: signalOrOptions } : (signalOrOptions ?? {});
  const form = new FormData();
  form.append("file", file);

  if (!options.onProgress) {
    return apiFetch<UploadResult>("/api/uploads", { method: "POST", body: form, signal: options.signal });
  }
  return uploadWithProgress(form, options.onProgress, options.signal);
}

function uploadWithProgress(
  form: FormData,
  onProgress: (progress: number) => void,
  signal?: AbortSignal,
): Promise<UploadResult> {
  const token = useAuthStore.getState().token;
  return new Promise<UploadResult>((resolve, reject) => {
    if (signal?.aborted) {
      reject(abortedError());
      return;
    }
    const xhr = new XMLHttpRequest();
    xhr.open("POST", buildUrl("/api/uploads"));
    xhr.setRequestHeader("Accept", "application/json");
    if (token) xhr.setRequestHeader("Authorization", `Bearer ${token}`);

    const onAbort = () => xhr.abort();
    signal?.addEventListener("abort", onAbort, { once: true });
    const cleanup = () => signal?.removeEventListener("abort", onAbort);

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(event.loaded / event.total);
    };
    xhr.onload = () => {
      cleanup();
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          onProgress(1);
          resolve(JSON.parse(xhr.responseText) as UploadResult);
        } catch {
          reject(new ApiError(xhr.status, "INTERNAL_ERROR", "Réponse invalide du serveur."));
        }
        return;
      }
      handleUnauthorized(xhr.status, token);
      reject(errorFromBody(xhr.status, xhr.responseText));
    };
    xhr.onerror = () => {
      cleanup();
      reject(networkError());
    };
    xhr.onabort = () => {
      cleanup();
      reject(abortedError());
    };
    xhr.send(form);
  });
}

/** Normalise n'importe quelle erreur levée en ApiError (pour l'affichage). */
export function toApiError(err: unknown): ApiError {
  if (err instanceof ApiError) return err;
  if (isAbortError(err)) return abortedError();
  return new ApiError(0, "INTERNAL_ERROR", "Une erreur inattendue est survenue.");
}

/**
 * Vrai si un fichier statique existe et a le type attendu (le fallback SPA renvoie du HTML en 200).
 * Ne lève jamais : toute erreur réseau vaut « absent ».
 */
export async function staticFileExists(url: string, expectedType: string, signal?: AbortSignal): Promise<boolean> {
  try {
    const res = await fetch(url, { method: "HEAD", signal });
    return res.ok && (res.headers.get("content-type") ?? "").includes(expectedType);
  } catch {
    return false;
  }
}

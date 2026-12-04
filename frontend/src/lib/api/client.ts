"use client";

import { useSession } from "@/features/auth/store/session.store";
import type { AuthResponse } from "@/features/auth/types";

/** Error de la API con mensaje en lenguaje claro y código opcional (p. ej. WINDOW_CLOSED). */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
  ) {
    super(message);
  }
}

type Query = Record<string, string | number | boolean | null | undefined>;

interface RequestOptions {
  query?: Query;
  body?: unknown;
  /** Rutas fuera de una cuenta (auth, panel central) */
  noAccount?: boolean;
  signal?: AbortSignal;
}

let refreshing: Promise<boolean> | null = null;

/** Renueva el access token con la cookie httpOnly. Una sola renovación a la vez. */
export function refreshSession(): Promise<boolean> {
  refreshing ??= (async () => {
    try {
      const res = await fetch("/api/auth/refresh", { method: "POST", credentials: "include" });
      if (!res.ok) {
        useSession.getState().clear();
        return false;
      }
      const data = (await res.json()) as AuthResponse;
      useSession.getState().setSession(data.accessToken, data.user);
      return true;
    } catch {
      useSession.getState().clear();
      return false;
    } finally {
      setTimeout(() => (refreshing = null), 0);
    }
  })();
  return refreshing;
}

function buildUrl(path: string, query?: Query) {
  const url = new URL(`/api${path}`, window.location.origin);
  for (const [k, v] of Object.entries(query ?? {})) {
    if (v !== undefined && v !== null && v !== "") url.searchParams.set(k, String(v));
  }
  return url.toString();
}

async function request<T>(method: string, path: string, opts: RequestOptions = {}, retried = false): Promise<T> {
  const { accessToken, activeAccountId } = useSession.getState();
  const headers: Record<string, string> = {};
  // Un formulario con archivo lleva su propio tipo de contenido (lo pone el navegador, con su separador).
  const esFormulario = typeof FormData !== "undefined" && opts.body instanceof FormData;
  if (opts.body !== undefined && !esFormulario) headers["content-type"] = "application/json";
  if (accessToken) headers.authorization = `Bearer ${accessToken}`;
  if (!opts.noAccount && activeAccountId) headers["x-account-id"] = activeAccountId;

  const res = await fetch(buildUrl(path, opts.query), {
    method,
    headers,
    body: opts.body === undefined ? undefined : esFormulario ? (opts.body as FormData) : JSON.stringify(opts.body),
    credentials: "include",
    signal: opts.signal,
  });

  if (res.status === 401 && !retried && !path.startsWith("/auth/")) {
    if (await refreshSession()) return request<T>(method, path, opts, true);
  }
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const raw = data?.message;
    const message = Array.isArray(raw) ? raw.join(" · ") : (raw ?? "Algo salió mal. Intenta de nuevo.");
    throw new ApiError(message, res.status, data?.code);
  }
  return data as T;
}

/** Pide un archivo (imagen…) con la sesión de la persona: un `<img src>` directo no puede llevar el token. */
async function requestBlob(path: string, opts: RequestOptions = {}, retried = false): Promise<Blob> {
  const { accessToken, activeAccountId } = useSession.getState();
  const headers: Record<string, string> = {};
  if (accessToken) headers.authorization = `Bearer ${accessToken}`;
  if (!opts.noAccount && activeAccountId) headers["x-account-id"] = activeAccountId;
  const res = await fetch(buildUrl(path, opts.query), { method: "GET", headers, credentials: "include", signal: opts.signal });
  if (res.status === 401 && !retried) {
    if (await refreshSession()) return requestBlob(path, opts, true);
  }
  if (!res.ok) {
    const data = await res.json().catch(() => null);
    throw new ApiError(data?.message ?? "No se pudo cargar el archivo", res.status, data?.code);
  }
  return res.blob();
}

/** Cliente HTTP único de la app. Los services de cada feature lo usan; los componentes no. */
export const api = {
  get: <T>(path: string, opts?: RequestOptions) => request<T>("GET", path, opts),
  blob: (path: string, opts?: RequestOptions) => requestBlob(path, opts),
  post: <T>(path: string, body?: unknown, opts?: RequestOptions) => request<T>("POST", path, { ...opts, body: body ?? {} }),
  put: <T>(path: string, body?: unknown, opts?: RequestOptions) => request<T>("PUT", path, { ...opts, body }),
  patch: <T>(path: string, body?: unknown, opts?: RequestOptions) => request<T>("PATCH", path, { ...opts, body }),
  delete: <T>(path: string, opts?: RequestOptions) => request<T>("DELETE", path, opts),
};

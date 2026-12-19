"use client";

import { useSession } from "@/features/auth/store/session.store";
import type { AuthResponse } from "@/features/auth/types";

/** Error de la API con mensaje en lenguaje claro y código opcional (p. ej. WINDOW_CLOSED). */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
    /** El cuerpo de la respuesta de error tal como llegó (para leer cifras como el tope), nunca para mostrarlo tal cual. */
    readonly body?: Record<string, unknown> | null,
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

const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Pide la renovación; si la red falla o el servidor responde 5xx, reintenta dos veces antes de rendirse. */
async function renovar(): Promise<Response> {
  let ultimo: Response | undefined;
  for (let intento = 0; intento < 3; intento++) {
    if (intento) await esperar(1_000 * intento);
    try {
      const res = await fetch("/api/auth/refresh", { method: "POST", credentials: "include" });
      if (res.status < 500) return res;
      ultimo = res;
    } catch (e) {
      if (intento === 2) throw e;
    }
  }
  return ultimo!;
}

/** Renueva el access token con la cookie httpOnly. Una sola renovación a la vez. */
export function refreshSession(): Promise<boolean> {
  refreshing ??= (async () => {
    try {
      const res = await renovar();
      // Solo una respuesta de «sesión inválida» cierra la sesión. Un corte de red o un error del servidor no: la cookie sigue vigente.
      if (res.status === 401 || res.status === 403) {
        useSession.getState().clear();
        return false;
      }
      if (!res.ok) return false;
      const data = (await res.json()) as AuthResponse;
      useSession.getState().setSession(data.accessToken, data.user);
      return true;
    } catch {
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
    // A4 · El servidor cerró la cuenta por falta de pago: la pantalla de bloqueo no espera a que el reloj del aparato coincida.
    if (res.status === 403 && data?.code === "CUENTA_BLOQUEADA") {
      const { activeAccountId: cuentaId, user, setBloqueoDelServidor } = useSession.getState();
      const cuenta = user?.accounts.find((a) => a.id === cuentaId);
      if (cuentaId) setBloqueoDelServidor({ cuentaId, planVenceEl: cuenta?.planVenceEl ?? null });
    }
    // G3 · El permiso de entrar a una cuenta ajena caducó (o nunca se pidió): se vuelve a «Empresas» a indicar el motivo.
    if (res.status === 403 && data?.code === "ENTRADA_SIN_MOTIVO" && typeof window !== "undefined") {
      const { user, setActiveAccount } = useSession.getState();
      const propia = user?.accounts.find((a) => !a.porOperador);
      if (propia) setActiveAccount(propia.id);
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- recarga completa a propósito: reinicia la sesión de la cuenta que ya no sirve
      if (!window.location.pathname.startsWith("/admin")) window.location.href = "/admin/empresas";
    }
    const raw = data?.message;
    const message = Array.isArray(raw) ? raw.join(" · ") : (raw ?? "Algo salió mal. Intenta de nuevo.");
    throw new ApiError(message, res.status, data?.code, data);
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

/** Pide un archivo con un POST (por ejemplo una exportación con los datos elegidos) y devuelve también el nombre que propone el servidor. */
/** Avance de la descarga de un archivo: `fraccion` de 0 a 1, o `null` si el servidor no avisó el tamaño. */
export type AvanceDescarga = { recibido: number; fraccion: number | null };

async function postForFile(path: string, body: unknown, onProgress?: (a: AvanceDescarga) => void, retried = false): Promise<{ blob: Blob; filename: string | null }> {
  const { accessToken, activeAccountId } = useSession.getState();
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (accessToken) headers.authorization = `Bearer ${accessToken}`;
  if (activeAccountId) headers["x-account-id"] = activeAccountId;
  const res = await fetch(buildUrl(path), { method: "POST", headers, body: JSON.stringify(body ?? {}), credentials: "include" });
  if (res.status === 401 && !retried && (await refreshSession())) return postForFile(path, body, onProgress, true);
  if (!res.ok) {
    const data = await res.json().catch(() => null);
    const raw = data?.message;
    throw new ApiError(Array.isArray(raw) ? raw.join(" · ") : (raw ?? "No se pudo generar el archivo"), res.status, data?.code, data);
  }
  const filename = /filename="?([^";]+)"?/i.exec(res.headers.get("content-disposition") ?? "")?.[1] ?? null;
  const total = Number(res.headers.get("content-length")) || null;
  if (!onProgress || !res.body) return { blob: await res.blob(), filename };
  // Se lee por pedazos para ir diciendo cuánto va.
  const lector = res.body.getReader();
  const partes: Uint8Array<ArrayBuffer>[] = [];
  let recibido = 0;
  for (;;) {
    const { done, value } = await lector.read();
    if (done) break;
    partes.push(value as Uint8Array<ArrayBuffer>);
    recibido += value.length;
    onProgress({ recibido, fraccion: total ? Math.min(recibido / total, 1) : null });
  }
  return { blob: new Blob(partes, { type: res.headers.get("content-type") ?? undefined }), filename };
}

interface UploadOptions {
  /** Cabeceras propias de la subida (nombre del archivo, texto de pie…); los valores ya vienen codificados. */
  headers?: Record<string, string>;
  /** Avance de la subida, de 0 a 1. */
  onProgress?: (fraccion: number) => void;
  signal?: AbortSignal;
}

/** Sube un archivo tal cual como cuerpo de la petición, con avance. Usa XMLHttpRequest porque fetch no informa el avance. */
async function uploadFile<T>(path: string, file: Blob, opts: UploadOptions = {}, retried = false): Promise<T> {
  const { accessToken, activeAccountId } = useSession.getState();
  const resultado = await new Promise<{ status: number; body: unknown }>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", buildUrl(path));
    xhr.withCredentials = true;
    xhr.setRequestHeader("content-type", file.type);
    if (accessToken) xhr.setRequestHeader("authorization", `Bearer ${accessToken}`);
    if (activeAccountId) xhr.setRequestHeader("x-account-id", activeAccountId);
    for (const [k, v] of Object.entries(opts.headers ?? {})) xhr.setRequestHeader(k, v);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) opts.onProgress?.(e.loaded / e.total);
    };
    xhr.onload = () => {
      let body: unknown = null;
      try {
        body = xhr.responseText ? JSON.parse(xhr.responseText) : null;
      } catch {
        body = null;
      }
      resolve({ status: xhr.status, body });
    };
    xhr.onerror = () => reject(new ApiError("No se pudo subir el archivo. Revisa tu conexión e inténtalo de nuevo.", 0));
    xhr.onabort = () => reject(new DOMException("Subida cancelada", "AbortError"));
    opts.signal?.addEventListener("abort", () => xhr.abort(), { once: true });
    if (opts.signal?.aborted) return reject(new DOMException("Subida cancelada", "AbortError"));
    xhr.send(file);
  });
  if (resultado.status === 401 && !retried && (await refreshSession())) return uploadFile<T>(path, file, opts, true);
  if (resultado.status < 200 || resultado.status >= 300) {
    const data = resultado.body as { message?: string | string[]; code?: string } | null;
    const raw = data?.message;
    throw new ApiError(Array.isArray(raw) ? raw.join(" · ") : (raw ?? "Algo salió mal. Intenta de nuevo."), resultado.status, data?.code);
  }
  opts.onProgress?.(1);
  return resultado.body as T;
}

/** Cliente HTTP único de la app. Los services de cada feature lo usan; los componentes no. */
export const api = {
  get: <T>(path: string, opts?: RequestOptions) => request<T>("GET", path, opts),
  blob: (path: string, opts?: RequestOptions) => requestBlob(path, opts),
  postFile: (path: string, body?: unknown, onProgress?: (a: AvanceDescarga) => void) => postForFile(path, body, onProgress),
  upload: <T>(path: string, file: Blob, opts?: UploadOptions) => uploadFile<T>(path, file, opts),
  post: <T>(path: string, body?: unknown, opts?: RequestOptions) => request<T>("POST", path, { ...opts, body: body ?? {} }),
  put: <T>(path: string, body?: unknown, opts?: RequestOptions) => request<T>("PUT", path, { ...opts, body }),
  patch: <T>(path: string, body?: unknown, opts?: RequestOptions) => request<T>("PATCH", path, { ...opts, body }),
  delete: <T>(path: string, opts?: RequestOptions) => request<T>("DELETE", path, opts),
};

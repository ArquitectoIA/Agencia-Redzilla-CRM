import { ApiError } from "@/lib/api/client";

/** El error en palabras de la persona: el límite de intentos y las caídas del servidor llegan en inglés o sin detalle. */
export function mensajeDeError(e: unknown): string {
  if (e instanceof ApiError) {
    if (e.status === 429) return "Demasiados intentos. Espera un minuto e inténtalo de nuevo.";
    if (e.status >= 500 && e.status !== 503) return "No pudimos conectar con el servidor. Intenta de nuevo en un momento.";
    return e.message;
  }
  return "No pudimos conectar con el servidor. Revisa tu conexión e inténtalo de nuevo.";
}

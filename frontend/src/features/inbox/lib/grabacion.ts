/** Una grabación de menos de esto se descarta: casi seguro fue un toque sin querer. */
export const MIN_GRABACION_MS = 1000;
/** Tope de una nota de voz. Pasado esto la grabación se detiene sola y queda lista para enviar. */
export const MAX_GRABACION_MS = 5 * 60 * 1000;

/** Formatos que sabe grabar cada navegador, del mejor al menos bueno: el servidor los convierte todos a nota de voz. */
const FORMATOS = ["audio/webm;codecs=opus", "audio/ogg;codecs=opus", "audio/webm", "audio/mp4"];

/** El primer formato de la lista que este navegador sabe grabar, o `undefined` para que use el suyo por defecto. */
export function elegirFormatoDeGrabacion(soporta: (tipo: string) => boolean): string | undefined {
  return FORMATOS.find((f) => soporta(f));
}

/** Minutos y segundos para el contador, por ejemplo `0:07` o `2:35`. */
export function tiempoLegible(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

/** Explica en lenguaje claro por qué no se pudo usar el micrófono. */
export function motivoSinMicrofono(error: unknown): string {
  const nombre = (error as { name?: string } | null)?.name;
  if (nombre === "NotAllowedError" || nombre === "SecurityError") return "No se pudo usar el micrófono porque no diste permiso. Actívalo en el candado de la barra de direcciones y vuelve a intentarlo.";
  if (nombre === "NotFoundError" || nombre === "OverconstrainedError") return "No se encontró ningún micrófono en este equipo.";
  if (nombre === "NotReadableError" || nombre === "AbortError") return "El micrófono está ocupado por otra aplicación. Ciérrala e inténtalo de nuevo.";
  return "No se pudo empezar a grabar. Inténtalo de nuevo.";
}

/** El navegador entrega la grabación como un bloque de datos; se convierte en un archivo con un nombre claro. */
export function archivoDeGrabacion(partes: Blob[], tipo: string): File {
  const base = tipo.split(";")[0].trim().toLowerCase() || "audio/webm";
  const extension = base === "audio/ogg" ? "ogg" : base === "audio/mp4" ? "m4a" : "webm";
  return new File(partes, `nota-de-voz.${extension}`, { type: tipo || base });
}

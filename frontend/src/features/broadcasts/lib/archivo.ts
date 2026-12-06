import { TEXTO_DE_ARCHIVO } from "./errores";

/** Los mismos topes del servidor: se avisa en la pantalla antes de subir algo que el servidor va a rechazar. */
export const TOPE_DE_ARCHIVO = 5 * 1024 * 1024;

/** Lo que se le dice a quien elige un archivo que no sirve; `null` si puede subirse (el servidor tiene la última palabra). */
export function revisarArchivoDeContactos(archivo: { name: string; size: number }): string | null {
  if (!/\.(xlsx|csv)$/i.test(archivo.name)) return TEXTO_DE_ARCHIVO.FILE_TYPE_NOT_SUPPORTED;
  if (archivo.size === 0) return TEXTO_DE_ARCHIVO.FILE_EMPTY;
  if (archivo.size > TOPE_DE_ARCHIVO) return TEXTO_DE_ARCHIVO.FILE_TOO_LARGE;
  return null;
}

/** Cuántos rechazados se listan como máximo: el servidor manda hasta 500 y avisa si hay más. */
export const TOPE_DE_RECHAZADAS = 500;

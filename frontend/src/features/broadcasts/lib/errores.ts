import { ApiError } from "@/lib/api/client";

export interface ErrorDeEnvio {
  texto: string;
  /** La siguiente petición, aunque sea igual, debe llevar una llave nueva (esta ya la usó otra definición). */
  nuevaLlave: boolean;
  /** La carga del archivo ya no sirve (venció o desapareció): lo que corresponde es quitar el archivo y subirlo otra vez. */
  cargaPerdida?: boolean;
}

const FALTA: Record<string, string> = {
  TEMPLATE: "La plantilla ya no está aprobada por Meta. Elige otra en el paso 1.",
  VARIABLES: "Falta de dónde sale algún dato de la plantilla. Revisa el paso 2.",
  MEDIA: "Falta el archivo que pide la plantilla. Revisa el paso 2.",
  AUDIENCE: "La audiencia aún no está lista. Revisa el paso 3.",
  AUDIENCE_TOO_LARGE: "La audiencia pasa el máximo de una difusión. Ajusta los filtros.",
};

const REVISAR_ARCHIVO = "Guárdalo de nuevo desde Excel, o como CSV, e inténtalo otra vez.";

/** Frases de los errores de la carga de archivo, por código del servidor. Nunca se muestra el texto crudo ni el código. */
export const TEXTO_DE_ARCHIVO: Record<string, string> = {
  FILE_EMPTY: "El archivo está vacío. Elige otro.",
  FILE_TOO_LARGE: "El archivo pesa más de 5 MB. Divídelo en partes más pequeñas e inténtalo de nuevo.",
  FILE_TYPE_NOT_SUPPORTED: "Solo se aceptan archivos de Excel (.xlsx) o CSV. Si tu archivo es de un Excel antiguo (.xls), guárdalo como .xlsx.",
  FILE_CORRUPT: "No pudimos leer el archivo: parece dañado o tener contraseña. Guárdalo de nuevo desde Excel e inténtalo otra vez.",
  FILE_UNSAFE: `El archivo trae contenido que no se permite por seguridad. ${REVISAR_ARCHIVO}`,
  FILE_TOO_MANY_ENTRIES: `El archivo es demasiado complejo por dentro. ${REVISAR_ARCHIVO}`,
  FILE_TOO_BIG_UNPACKED: "El archivo es demasiado grande por dentro. Guárdalo de nuevo desde Excel, o como CSV, con menos contenido.",
  FILE_TOO_MANY_ROWS: "El archivo tiene más de 5 000 filas. Divídelo en partes de 5 000 filas o menos.",
  FILE_TOO_MANY_COLUMNS: "El archivo tiene demasiadas columnas (el máximo es 200). Quita las que no necesitas.",
  FILE_NO_DATA: "El archivo no tiene filas con datos debajo de la fila de títulos.",
  FILE_TOO_MUCH_CONTENT: "El archivo tiene demasiado contenido (demasiadas celdas con datos o textos muy largos). Quita columnas o textos que no necesitas e inténtalo de nuevo.",
  IMPORT_TOO_MUCH_CONTENT: "El archivo tiene demasiado contenido. Quita columnas o filas que no necesites e inténtalo de nuevo.",
  IMPORT_TOO_MANY_PENDING: "Tienes muchos archivos subidos sin terminar. Se liberan solos en un día; si necesitas subir ya, avisa a soporte.",
  IMPORT_RATE_UNAVAILABLE: "No se pueden cargar archivos en este momento. Inténtalo de nuevo en un minuto.",
  IMPORT_BUSY: "Hay muchas cargas confirmándose. Inténtalo en un momento.",
  IMPORT_ALREADY_CONFIRMED: "Esta carga ya se confirmó y no se puede descartar.",
  IMPORT_EXPIRED: "Esta carga venció. Sube el archivo otra vez.",
  IMPORT_UPLOADER_GONE: "Esta carga ya no se puede usar. Sube el archivo otra vez.",
  COLUMN_NOT_FOUND: "Una de las columnas elegidas ya no está en el archivo. Vuelve a elegirlas.",
  COLUMN_REPEATED: "La columna del nombre y la del teléfono deben ser distintas.",
};

/** Con estos la carga ya no sirve: hay que subir el archivo otra vez. */
const CARGA_PERDIDA = new Set(["IMPORT_EXPIRED", "IMPORT_UPLOADER_GONE"]);

const NO_ENCONTRADA = "Carga no encontrada: sube el archivo otra vez.";

/** Lo que se dice cuando el conteo o el envío descubren que la carga del archivo ya no existe. */
export const TEXTO_CARGA_PERDIDA = "Esta carga venció o ya no existe. Quita el archivo y súbelo otra vez.";

/** ¿El servidor dice que la carga del archivo venció, ya no se puede usar o no se encuentra? */
export const esCargaPerdida = (e: unknown) => e instanceof ApiError && (CARGA_PERDIDA.has(e.code ?? "") || (e.status === 404 && /carga no encontrada/i.test(e.message)));

function textoDeArchivo(e: ApiError): string | null {
  if (e.code === "IMPORT_RATE_LIMITED") {
    const s = Number(e.body?.retryAfterSeconds);
    return `Hiciste muchas cargas seguidas. ${Number.isFinite(s) && s > 0 ? `Espera ${Math.ceil(s)} ${Math.ceil(s) === 1 ? "segundo" : "segundos"}` : "Espera un momento"} e inténtalo de nuevo.`;
  }
  if (e.code && TEXTO_DE_ARCHIVO[e.code]) return TEXTO_DE_ARCHIVO[e.code];
  return null;
}

/** Lo que se lee cuando falla subir o confirmar un archivo; `reiniciar` = la carga ya no sirve y hay que subir el archivo otra vez. */
export function errorDeArchivo(e: unknown): { texto: string; reiniciar: boolean } {
  if (!(e instanceof ApiError) || e.status === 0) return { texto: "No se pudo subir el archivo. Revisa tu conexión e inténtalo de nuevo.", reiniciar: false };
  const propio = textoDeArchivo(e);
  if (propio) return { texto: propio, reiniciar: CARGA_PERDIDA.has(e.code ?? "") };
  if (e.status === 413) return { texto: TEXTO_DE_ARCHIVO.FILE_TOO_LARGE, reiniciar: false };
  if (e.status === 404) return { texto: NO_ENCONTRADA, reiniciar: true };
  if (e.status === 403) return { texto: "Ya no tienes permiso para usar difusiones. Un propietario o administrador te lo puede dar en Ajustes, en la pestaña Equipo.", reiniciar: false };
  if (e.status === 401) return { texto: "Tu sesión se cerró. Vuelve a entrar.", reiniciar: false };
  return { texto: "No pudimos procesar el archivo por un problema nuestro o de tu conexión. Inténtalo de nuevo en un momento.", reiniciar: false };
}

const num = (v: unknown) => (typeof v === "number" ? v : Number(v));

/** Texto de la audiencia que pasa el tope, el mismo en el resumen y en el error del servidor. */
export const textoDeTope = (cap: number, over: number) => `Esta difusión admite hasta ${new Intl.NumberFormat("es-CO").format(cap)} destinatarios; sobran ${new Intl.NumberFormat("es-CO").format(over)}. Ajusta los filtros.`;

/** El texto del servidor solo si no deja ver claves internas (`body.2`, `header.nombre`, `variables`…). */
function textoSeguro(texto: string): string | null {
  return !texto.trim() || /\b(body|header|footer)\.[\w.[\]]+|\bvariables\b|\b\w+(Id|Ids|Key)\b|\[object|undefined/.test(texto) ? null : texto;
}

/**
 * Lo que la persona lee cuando el servidor rechaza o no responde. Nunca el texto crudo de un error del servidor ni
 * códigos internos: solo frases hechas aquí (o el mensaje de un 4xx de negocio, que el servidor escribe en español claro).
 */
export function errorDeEnvio(e: unknown): ErrorDeEnvio {
  if (!(e instanceof ApiError)) return { texto: "No se pudo enviar: parece que no hay conexión. Puedes volver a pulsar el botón: si no cambias nada, no se enviará dos veces.", nuevaLlave: false };
  const body = e.body ?? {};
  switch (e.code) {
    case "REQUEST_KEY_REUSED":
      return { texto: "Cambió algo de la difusión mientras se enviaba. Revisa los datos y vuelve a pulsar el botón.", nuevaLlave: true };
    case "REQUEST_KEY_TAKEN":
      return { texto: "No se pudo registrar este envío. Vuelve a pulsar el botón para intentarlo de nuevo.", nuevaLlave: true };
    case "AUDIENCE_TOO_LARGE":
      return Number.isFinite(num(body.cap)) && Number.isFinite(num(body.over)) ? { texto: textoDeTope(num(body.cap), num(body.over)), nuevaLlave: false } : { texto: "La audiencia pasa el máximo de una difusión. Ajusta los filtros.", nuevaLlave: false };
    case "AUDIENCE_EMPTY":
      return { texto: "La audiencia no tiene a nadie a quien enviar. Ajusta los filtros.", nuevaLlave: false };
    case "CONSENT_REQUIRED":
      return { texto: "Marca la casilla de responsabilidad para continuar.", nuevaLlave: false };
    case "SCHEDULE_IN_PAST":
      return { texto: "Esa fecha y hora ya pasó. Elige una futura.", nuevaLlave: false };
    case "SCHEDULE_TOO_FAR":
      return { texto: "Solo se puede programar con hasta un año de anticipación. Elige una fecha más cercana.", nuevaLlave: false };
    case "NOT_READY": {
      const faltas = Array.isArray(body.missing) ? (body.missing as string[]).filter((m) => m in FALTA) : [];
      return { texto: faltas.length ? (faltas.length === 1 ? FALTA[faltas[0]] : `A la difusión le falta algo. ${faltas.map((m) => FALTA[m]).join(" ")}`) : "A la difusión le falta algo para poder enviarse. Revisa los pasos.", nuevaLlave: false };
    }
  }
  if (esCargaPerdida(e)) return { texto: TEXTO_CARGA_PERDIDA, nuevaLlave: false, cargaPerdida: true };
  const deArchivo = textoDeArchivo(e);
  if (deArchivo) return { texto: deArchivo, nuevaLlave: false };
  if (e.status === 403) return { texto: "Ya no tienes permiso para usar difusiones. Un propietario o administrador te lo puede dar en Ajustes, en la pestaña Equipo.", nuevaLlave: false };
  if (e.status === 401) return { texto: "Tu sesión se cerró. Vuelve a entrar.", nuevaLlave: false };
  // Un 400 es validación del servidor: su texto habla de campos internos, nunca se muestra. Un 404 o un 422 de negocio sí vienen en español claro.
  if (e.status === 400) return { texto: "No pudimos enviar esta difusión tal como está. Revisa los pasos.", nuevaLlave: false };
  if (e.status === 404 || e.status === 422) return { texto: textoSeguro(e.message) ?? "No pudimos enviar esta difusión tal como está. Revisa los pasos.", nuevaLlave: false };
  return { texto: "No se pudo enviar por un problema nuestro o de tu conexión. Puedes volver a pulsar el botón: si no cambias nada, no se enviará dos veces.", nuevaLlave: false };
}

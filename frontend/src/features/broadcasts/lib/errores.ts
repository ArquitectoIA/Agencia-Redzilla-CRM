import { ApiError } from "@/lib/api/client";

export interface ErrorDeEnvio {
  texto: string;
  /** La siguiente petición, aunque sea igual, debe llevar una llave nueva (esta ya la usó otra definición). */
  nuevaLlave: boolean;
}

const FALTA: Record<string, string> = {
  TEMPLATE: "La plantilla ya no está aprobada por Meta. Elige otra en el paso 1.",
  VARIABLES: "Falta de dónde sale algún dato de la plantilla. Revisa el paso 2.",
  MEDIA: "Falta el archivo que pide la plantilla. Revisa el paso 2.",
  AUDIENCE: "La audiencia aún no está lista. Revisa el paso 3.",
  AUDIENCE_TOO_LARGE: "La audiencia pasa el máximo de una difusión. Ajusta los filtros.",
};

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
  if (e.status === 403) return { texto: "Ya no tienes permiso para usar difusiones. Un propietario o administrador te lo puede dar en Ajustes, en la pestaña Equipo.", nuevaLlave: false };
  if (e.status === 401) return { texto: "Tu sesión se cerró. Vuelve a entrar.", nuevaLlave: false };
  // Un 400 es validación del servidor: su texto habla de campos internos, nunca se muestra. Un 404 o un 422 de negocio sí vienen en español claro.
  if (e.status === 400) return { texto: "No pudimos enviar esta difusión tal como está. Revisa los pasos.", nuevaLlave: false };
  if (e.status === 404 || e.status === 422) return { texto: textoSeguro(e.message) ?? "No pudimos enviar esta difusión tal como está. Revisa los pasos.", nuevaLlave: false };
  return { texto: "No se pudo enviar por un problema nuestro o de tu conexión. Puedes volver a pulsar el botón: si no cambias nada, no se enviará dos veces.", nuevaLlave: false };
}

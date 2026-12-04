export type ClaseDeArchivo = "IMAGE" | "AUDIO" | "VIDEO" | "DOCUMENT";

const MB = 1024 * 1024;

/** Lo mismo que acepta el servidor (que es lo que acepta WhatsApp); el servidor vuelve a comprobarlo. */
const TIPOS: Record<ClaseDeArchivo, { tipos: string[]; limite: number; nombre: string }> = {
  IMAGE: { tipos: ["image/jpeg", "image/png"], limite: 5 * MB, nombre: "una imagen" },
  AUDIO: { tipos: ["audio/ogg", "audio/mpeg", "audio/mp4", "audio/aac", "audio/amr"], limite: 16 * MB, nombre: "un audio" },
  VIDEO: { tipos: ["video/mp4", "video/3gpp"], limite: 16 * MB, nombre: "un video" },
  DOCUMENT: {
    tipos: [
      "application/pdf",
      "application/msword",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "application/vnd.ms-excel",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "application/vnd.ms-powerpoint",
      "application/vnd.openxmlformats-officedocument.presentationml.presentation",
      "text/plain",
      "text/csv",
    ],
    limite: 100 * MB,
    nombre: "un documento",
  },
};

/** Valor para el `accept` del selector de archivos. */
export const ACEPTA_ARCHIVOS = (Object.values(TIPOS).flatMap((c) => c.tipos)).join(",");

/**
 * Lo que se elige desde el clip. Cada opción envía una cosa distinta en WhatsApp: una foto o un video se ven en el chat,
 * un audio llega como archivo de audio (no como nota de voz; esa se graba con el micrófono) y un documento se descarga.
 */
export type GrupoDeAdjunto = "MULTIMEDIA" | "AUDIO" | "DOCUMENTO";

export const GRUPOS_DE_ADJUNTO: Record<GrupoDeAdjunto, { clases: ClaseDeArchivo[]; accept: string; etiqueta: string; ayuda: string }> = {
  MULTIMEDIA: { clases: ["IMAGE", "VIDEO"], accept: [...TIPOS.IMAGE.tipos, ...TIPOS.VIDEO.tipos].join(","), etiqueta: "Foto o video", ayuda: "JPG, PNG o MP4" },
  AUDIO: { clases: ["AUDIO"], accept: TIPOS.AUDIO.tipos.join(","), etiqueta: "Audio", ayuda: "Llega como archivo de audio" },
  DOCUMENTO: { clases: ["DOCUMENT"], accept: TIPOS.DOCUMENT.tipos.join(","), etiqueta: "Documento", ayuda: "PDF, Word, Excel, texto" },
};

/** ¿El archivo elegido es de lo que se pidió? Si no, el motivo en lenguaje claro (el selector del sistema deja elegir «todos los archivos»). */
export function revisarGrupo(clase: ClaseDeArchivo, grupo: GrupoDeAdjunto): { ok: true } | { ok: false; motivo: string } {
  if (GRUPOS_DE_ADJUNTO[grupo].clases.includes(clase)) return { ok: true };
  const real = (Object.keys(GRUPOS_DE_ADJUNTO) as GrupoDeAdjunto[]).find((g) => GRUPOS_DE_ADJUNTO[g].clases.includes(clase));
  return { ok: false, motivo: `Elegiste ${GRUPOS_DE_ADJUNTO[grupo].etiqueta.toLowerCase()}, pero ese archivo es ${TIPOS[clase].nombre}. Usa «${real ? GRUPOS_DE_ADJUNTO[real].etiqueta : "otra opción"}» del clip.` };
}

/**
 * Algunos navegadores en Windows dan a los .csv el tipo de Excel (o ninguno). Se corrige antes de revisarlo y de subirlo,
 * para que el servidor reciba un CSV de verdad y no lo rechace por no parecerse a un archivo de Excel.
 */
export function normalizarArchivo(f: File): File {
  const tipo = f.type.split(";")[0].trim().toLowerCase();
  if (/\.csv$/i.test(f.name) && ["", "application/vnd.ms-excel", "application/csv", "text/x-csv"].includes(tipo)) {
    return new File([f], f.name, { type: "text/csv", lastModified: f.lastModified });
  }
  return f;
}

export type RevisionDeArchivo = { ok: true; clase: ClaseDeArchivo } | { ok: false; motivo: string };

/** ¿Se puede enviar este archivo por WhatsApp? Si no, el motivo en lenguaje claro. */
export function revisarArchivo(f: { type: string; size: number; name: string }): RevisionDeArchivo {
  const tipo = f.type.split(";")[0].trim().toLowerCase();
  const clase = (Object.keys(TIPOS) as ClaseDeArchivo[]).find((c) => TIPOS[c].tipos.includes(tipo));
  if (!clase) return { ok: false, motivo: `«${f.name}» no se puede enviar por WhatsApp. Usa imágenes JPG o PNG, video MP4, audio o documentos de oficina o PDF.` };
  if (f.size === 0) return { ok: false, motivo: `«${f.name}» está vacío.` };
  if (f.size > TIPOS[clase].limite) return { ok: false, motivo: `«${f.name}» pesa demasiado: ${TIPOS[clase].nombre} puede pesar hasta ${TIPOS[clase].limite / MB} MB.` };
  return { ok: true, clase };
}

export function tamanoLegible(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < MB) return `${Math.round(bytes / 1024)} KB`;
  const mb = bytes / MB;
  return `${Number.isInteger(mb) ? mb : mb.toFixed(1).replace(".", ",")} MB`;
}

import type { ClaseDeArchivo } from "./archivos";

/** Un archivo de la biblioteca de la cuenta, tal como lo entrega el servidor. */
export interface ArchivoDeBiblioteca {
  id: string;
  kind: ClaseDeArchivo;
  mimeType: string;
  fileName: string | null;
  sizeBytes: number | null;
  createdAt: string;
}

const NOMBRE_DE_CLASE: Record<ClaseDeArchivo, string> = { IMAGE: "Imagen", AUDIO: "Audio", VIDEO: "Video", DOCUMENT: "Documento" };

/** Cómo se llama el tipo de archivo en la lista («Imagen», «Documento»…). */
export const nombreDeClase = (clase: ClaseDeArchivo) => NOMBRE_DE_CLASE[clase];

/** Un archivo sin nombre guardado se muestra con el de su tipo, para que la lista nunca tenga huecos. */
export const nombreParaMostrar = (a: Pick<ArchivoDeBiblioteca, "fileName" | "kind">) => a.fileName?.trim() || nombreDeClase(a.kind);

/** Quién gestiona el equipo puede borrar de la biblioteca; el resto la usa pero no la vacía. */
export const puedeBorrarDeBiblioteca = (rol: string | undefined) => ["OWNER", "ADMIN", "MANAGER"].includes(rol ?? "");

/** Los audios no llevan texto de pie en WhatsApp: al enviarlos desde la biblioteca el texto se queda en la caja. */
export const admiteTextoDePie = (clase: ClaseDeArchivo) => clase !== "AUDIO";

/** Cuántos archivos se pueden mandar de una vez desde la biblioteca (más sería una avalancha para quien los recibe). */
export const MAX_ENVIO_JUNTO = 10;

/** Filtros de la biblioteca: todos o un tipo. */
export type FiltroDeBiblioteca = "TODOS" | ClaseDeArchivo;

/** Los archivos que cumplen el tipo elegido y contienen lo buscado en su nombre (sin importar mayúsculas ni tildes). */
export function filtrarBiblioteca<T extends Pick<ArchivoDeBiblioteca, "kind" | "fileName">>(archivos: T[], busqueda: string, filtro: FiltroDeBiblioteca): T[] {
  const plano = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const q = plano(busqueda.trim());
  return archivos.filter((a) => (filtro === "TODOS" || a.kind === filtro) && (!q || plano(nombreParaMostrar(a)).includes(q)));
}

/**
 * A qué archivo le toca el texto de la caja de respuesta cuando se mandan varios: al primero que admite texto de pie
 * (un audio no lo admite). Devuelve su posición, o -1 si ninguno lo admite.
 */
export const posicionDelPie = (clases: ClaseDeArchivo[]) => clases.findIndex(admiteTextoDePie);

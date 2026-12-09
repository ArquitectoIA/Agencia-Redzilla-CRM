import type { Message } from "../types";

/** Cuántas fotos se muestran en miniatura en la ficha (las más recientes). */
export const MAX_FOTOS_EN_FICHA = 6;

export type HistorialDelChat = {
  imagenes: number;
  videos: number;
  audios: number;
  documentos: number;
  total: number;
  /** Las últimas fotos del chat, la más nueva primero. */
  fotos: Message[];
};

const esSticker = (m: Message) => (m.payload as { kind?: string } | null | undefined)?.kind === "sticker";

/**
 * Lo compartido en el chat: cuenta fotos, videos, audios y documentos que de verdad existen.
 * No cuenta stickers (son decoración), ni lo que sigue subiéndose, ni lo que falló al enviarse.
 */
export function historialDelChat(mensajes: readonly Message[]): HistorialDelChat {
  const cuenta = { imagenes: 0, videos: 0, audios: 0, documentos: 0 };
  const fotos: Message[] = [];
  for (const m of mensajes) {
    if (!m.attachment || m.optimistic || m.status === "FAILED" || esSticker(m)) continue;
    if (m.attachment.kind === "IMAGE") {
      cuenta.imagenes += 1;
      fotos.push(m);
    } else if (m.attachment.kind === "VIDEO") cuenta.videos += 1;
    else if (m.attachment.kind === "AUDIO") cuenta.audios += 1;
    else if (m.attachment.kind === "DOCUMENT") cuenta.documentos += 1;
  }
  fotos.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  return { ...cuenta, total: cuenta.imagenes + cuenta.videos + cuenta.audios + cuenta.documentos, fotos: fotos.slice(0, MAX_FOTOS_EN_FICHA) };
}

/** Un enlace que alguien escribió en el chat, con el mensaje donde apareció. */
export type EnlaceDelChat = { url: string; mensaje: Message };

const PATRON_DE_ENLACE = /\b(?:https?:\/\/|www\.)[^\s<>"']+/gi;

/** Los enlaces de un texto, sin la puntuación que lo cierra («mira https://x.com/a.» no incluye el punto). Solo http y https. */
export function enlacesDelTexto(texto: string): string[] {
  const encontrados = texto.match(PATRON_DE_ENLACE) ?? [];
  const limpios = encontrados.map((e) => e.replace(/[.,;:!?)\]}]+$/, "")).filter((e) => e.length > 4);
  return limpios.map((e) => (/^https?:\/\//i.test(e) ? e : `https://${e}`));
}

/** El sitio de un enlace («www.» no se muestra); si no se puede leer, el enlace tal cual. */
export function sitioDelEnlace(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

export type CategoriasDelChat = {
  imagenes: Message[];
  videos: Message[];
  audios: Message[];
  documentos: Message[];
  enlaces: EnlaceDelChat[];
};

/**
 * Todo lo compartido en el chat, separado por tipo y con lo más nuevo primero: imágenes, videos, audios, documentos y
 * enlaces. Igual que el resumen de la ficha, no cuenta stickers, lo que sigue subiéndose ni lo que falló al enviarse; los
 * enlaces salen solo de lo que se escribió al cliente o se recibió de él (no de las notas internas ni del sistema).
 */
export function categoriasDelChat(mensajes: readonly Message[]): CategoriasDelChat {
  const c: CategoriasDelChat = { imagenes: [], videos: [], audios: [], documentos: [], enlaces: [] };
  const masNuevoPrimero = [...mensajes].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  for (const m of masNuevoPrimero) {
    if (m.optimistic || m.status === "FAILED") continue;
    if (m.attachment && !esSticker(m)) {
      if (m.attachment.kind === "IMAGE") c.imagenes.push(m);
      else if (m.attachment.kind === "VIDEO") c.videos.push(m);
      else if (m.attachment.kind === "AUDIO") c.audios.push(m);
      else if (m.attachment.kind === "DOCUMENT") c.documentos.push(m);
    }
    if (m.body && m.type !== "NOTE" && m.senderType !== "SYSTEM") {
      for (const url of new Set(enlacesDelTexto(m.body))) c.enlaces.push({ url, mensaje: m });
    }
  }
  return c;
}

const MES = new Intl.DateTimeFormat("es", { month: "long", year: "numeric" });

/** Agrupa por mes, como WhatsApp: «Este mes» y luego «noviembre de 2026»… Conserva el orden en que vienen. */
export function agruparPorMes<T>(items: readonly T[], fechaDe: (item: T) => string, ahora: Date = new Date()): { titulo: string; items: T[] }[] {
  const grupos: { clave: string; titulo: string; items: T[] }[] = [];
  for (const item of items) {
    const f = new Date(fechaDe(item));
    const clave = `${f.getFullYear()}-${f.getMonth()}`;
    let g = grupos.find((x) => x.clave === clave);
    if (!g) {
      const esteMes = f.getFullYear() === ahora.getFullYear() && f.getMonth() === ahora.getMonth();
      const texto = MES.format(f);
      g = { clave, titulo: esteMes ? "Este mes" : texto.charAt(0).toUpperCase() + texto.slice(1), items: [] };
      grupos.push(g);
    }
    g.items.push(item);
  }
  return grupos.map(({ titulo, items }) => ({ titulo, items }));
}

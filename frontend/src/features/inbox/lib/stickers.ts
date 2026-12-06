/** Un sticker de la cuenta, tal como lo entrega el servidor. */
export interface StickerDeCuenta {
  id: string;
  fileName: string | null;
  sizeBytes: number | null;
  createdAt: string;
}

/** Topes de WhatsApp para un sticker WebP (documentación de Meta): el servidor vuelve a comprobarlos. */
export const MAX_STICKER_QUIETO = 100 * 1024;
export const MAX_STICKER_ANIMADO = 500 * 1024;

/** Lo que se le explica a quien sube un sticker, siempre a la vista: WhatsApp solo acepta WebP. */
export const AYUDA_STICKERS = {
  titulo: "Sube tus stickers en formato WebP (.webp)",
  detalle: "Pesan hasta 100 KB (500 KB si son animados). Deben medir exactamente 512 × 512 px: con otro tamaño WhatsApp los rechaza.",
  conversion: "Si tu imagen es PNG o JPG, conviértela a WebP antes de subirla.",
} as const;

export const MENSAJE_SOLO_WEBP = "Los stickers deben ser archivos WebP (.webp). Convierte tu imagen a WebP y vuelve a subirla.";

export type RevisionDeSticker = { ok: true } | { ok: false; motivo: string };

/** ¿Se puede subir este archivo como sticker? Solo WebP y dentro del tope; si no, el motivo en lenguaje claro. */
export function revisarSticker(f: { type: string; size: number; name: string }): RevisionDeSticker {
  const tipo = f.type.split(";")[0].trim().toLowerCase();
  // Algunos sistemas no dan tipo a un .webp: se acepta por la extensión y el servidor revisa el contenido.
  const esWebp = tipo === "image/webp" || (tipo === "" && /\.webp$/i.test(f.name));
  if (!esWebp) return { ok: false, motivo: `«${f.name}» no es WebP. ${MENSAJE_SOLO_WEBP}` };
  if (f.size === 0) return { ok: false, motivo: `«${f.name}» está vacío.` };
  if (f.size > MAX_STICKER_ANIMADO) return { ok: false, motivo: `«${f.name}» pesa demasiado: un sticker puede pesar hasta 500 KB (100 KB si no es animado).` };
  return { ok: true };
}

/** Un `.webp` sin tipo se sube con su tipo correcto (el servidor lo exige en la cabecera). */
export function normalizarSticker(f: File): File {
  return f.type === "" && /\.webp$/i.test(f.name) ? new File([f], f.name, { type: "image/webp", lastModified: f.lastModified }) : f;
}

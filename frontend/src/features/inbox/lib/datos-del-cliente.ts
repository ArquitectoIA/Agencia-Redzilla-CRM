import type { ChannelType } from "../types";

/** El identificador propio de cada plataforma: es el «ID» que se enseña junto al teléfono. */
const ID_POR_CANAL: Record<ChannelType, string> = {
  WHATSAPP: "BSUID",
  INSTAGRAM: "IGSID",
  MESSENGER: "PSID",
  TELEGRAM: "TELEGRAM_ID",
  TIKTOK: "TIKTOK_ID",
  WEBCHAT: "VISIT_ID",
};

/** Un ID largo se acorta por el medio (se ve completo al pasar el mouse y al copiarlo). */
const LARGO_MAXIMO_DEL_ID = 14;

export type DatosDelCliente = {
  /** Teléfono tal como está guardado (sin dar formato), o null si el cliente no tiene. */
  telefono: string | null;
  /** ID de la plataforma del canal del chat, completo, o null. */
  id: string | null;
  /** Usuario de WhatsApp sin la «@» (solo en chats de WhatsApp), o null si el cliente no tiene. */
  usuario: string | null;
};

/** Teléfono, ID y usuario del cliente para el encabezado del chat. Lo que no existe no se inventa: llega null. */
export function datosDelCliente(identificadores: readonly { type: string; value: string }[], canal: ChannelType): DatosDelCliente {
  const buscar = (tipo: string, valido: (v: string) => boolean = () => true) => identificadores.map((i) => (i.type === tipo ? i.value.trim() : "")).find((v) => v !== "" && valido(v)) ?? null;
  // Un «teléfono» sin ningún dígito («N/A») no se enseña: saldría una pastilla con un «+» suelto.
  return {
    telefono: buscar("PHONE", (v) => /\d/.test(v)),
    id: buscar(ID_POR_CANAL[canal]),
    // El usuario es de WhatsApp: en un chat de otra plataforma no se enseña.
    usuario: canal === "WHATSAPP" ? buscar("WA_USERNAME")?.replace(/^@/, "") || null : null,
  };
}

/** «3f9a1c…c21b»: los primeros y los últimos caracteres; un ID corto se deja entero. */
export function abreviarId(id: string): string {
  if (id.length <= LARGO_MAXIMO_DEL_ID) return id;
  return `${id.slice(0, 6)}…${id.slice(-4)}`;
}

/** Lo que se copia del teléfono: «+» y solo dígitos, igual que lo que se ve en la pastilla (`formatPhone`). */
export function telefonoParaCopiar(telefono: string): string {
  return `+${telefono.replace(/\D/g, "")}`;
}

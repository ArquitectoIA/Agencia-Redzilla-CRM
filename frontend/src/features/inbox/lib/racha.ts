/** Lo mínimo de un mensaje para saber si sigue a otro del mismo autor. */
interface DeRacha {
  type: string;
  direction: string;
  senderType: string;
  senderUserId?: string | null;
}

/**
 * ¿Este mensaje sigue, sin nadie en medio, a uno del mismo autor? Solo el primero de una racha lleva la punta de la burbuja
 * (como en WhatsApp); los demás van lisos. Las notas no son burbujas, así que cortan la racha, y cuando habla otra persona (o
 * habla el cliente y luego el equipo) la punta vuelve a salir.
 */
export function sigueALaRacha(anterior: DeRacha | undefined, m: DeRacha): boolean {
  if (!anterior || anterior.type === "NOTE" || m.type === "NOTE") return false;
  return anterior.direction === m.direction && anterior.senderType === m.senderType && (anterior.senderUserId ?? null) === (m.senderUserId ?? null);
}

/** Estados que el servidor reparte por tiempo real y guarda en la llamada. */
export type EstadoDeLlamada = "RINGING" | "ANSWERING" | "ACCEPTED" | "ENDED" | "REJECTED" | "MISSED";

/** Aviso `call.incoming`: una llamada nueva suena. */
export interface AvisoDeLlamadaEntrante {
  callId: string;
  conversationId: string;
  personId: string;
  nombre: string;
  desde: string;
}

/** Aviso `call.updated`: la llamada cambió de estado (la tomó alguien, terminó, la rechazaron…). */
export interface AvisoDeCambioDeLlamada {
  callId: string;
  conversationId: string;
  estado: EstadoDeLlamada;
  answeredById?: string;
  duracionSeg?: number;
}

/** Una llamada que todavía no terminó, tal como la ve esta pestaña. */
export interface LlamadaActiva {
  callId: string;
  conversationId: string;
  personId: string;
  nombre: string;
  desde: string;
  /** La tomó esta persona (la que está en esta pestaña) y sigue en curso. */
  mia: boolean;
}

/** Una llamada guardada, como la devuelve `GET /calls/persona/:id` (sin la oferta de audio). */
export interface LlamadaGuardada {
  id: string;
  status: EstadoDeLlamada;
  startedAt: string;
  endedAt: string | null;
  durationSec: number | null;
  answeredById: string | null;
}

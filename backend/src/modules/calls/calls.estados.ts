/**
 * Estados de una llamada que entra.
 *   RINGING → ANSWERING (una persona la toma) → ACCEPTED (audio conectado) → ENDED
 * Salidas laterales: REJECTED (la rechaza el equipo) y MISSED (nadie la contesta). Un estado final no cambia nunca.
 */
export type EstadoLlamada = 'RINGING' | 'ANSWERING' | 'ACCEPTED' | 'ENDED' | 'REJECTED' | 'MISSED';

export const ESTADOS_FINALES: readonly EstadoLlamada[] = ['ENDED', 'REJECTED', 'MISSED'];

const PERMITIDOS: Record<EstadoLlamada, readonly EstadoLlamada[]> = {
  RINGING: ['ANSWERING', 'REJECTED', 'MISSED'],
  ANSWERING: ['ACCEPTED', 'ENDED', 'MISSED'],
  ACCEPTED: ['ENDED'],
  ENDED: [],
  REJECTED: [],
  MISSED: [],
};

export function esFinal(estado: EstadoLlamada): boolean {
  return ESTADOS_FINALES.includes(estado);
}

export function puedePasar(de: EstadoLlamada, a: EstadoLlamada): boolean {
  return PERMITIDOS[de].includes(a);
}

/** Estados desde los que se puede llegar a `hacia` (para que la base solo cambie una llamada que sigue en uno de ellos). */
export function estadosPrevios(hacia: EstadoLlamada): EstadoLlamada[] {
  return (Object.keys(PERMITIDOS) as EstadoLlamada[]).filter((de) => PERMITIDOS[de].includes(hacia));
}

/**
 * Cómo termina una llamada según el aviso `terminate` de Meta. Con duración alguien contestó. Sin duración, si el audio ya
 * estaba conectado se cuenta desde ese momento; si no, nadie la contestó.
 */
export function desenlaceDeTerminate(datos: {
  estadoActual: EstadoLlamada;
  status: 'COMPLETED' | 'FAILED';
  durationSec?: number;
  errorMessage?: string;
  conectadaEn?: Date | null;
  ahora?: Date;
}): { estado: 'ENDED' | 'MISSED'; duracionSeg?: number; motivo?: string } {
  if (datos.durationSec && datos.durationSec > 0) return { estado: 'ENDED', duracionSeg: datos.durationSec };
  if (datos.estadoActual === 'ACCEPTED' && datos.conectadaEn) {
    const segundos = Math.max(1, Math.round(((datos.ahora ?? new Date()).getTime() - datos.conectadaEn.getTime()) / 1000));
    return { estado: 'ENDED', duracionSeg: segundos };
  }
  return { estado: 'MISSED', ...(datos.status === 'FAILED' && datos.errorMessage ? { motivo: datos.errorMessage } : {}) };
}

/** Texto de la fila de una llamada en el chat y en la vista previa de la lista. */
export type EstadoDeLlamada = 'RINGING' | 'ANSWERING' | 'ACCEPTED' | 'ENDED' | 'REJECTED' | 'MISSED';

const dos = (n: number) => String(n).padStart(2, '0');

/** «mm:ss». */
export function duracionDeLlamada(segundos: number): string {
  const s = Math.max(0, Math.round(segundos));
  return `${dos(Math.floor(s / 60))}:${dos(s % 60)}`;
}

export function textoDeLlamada(estado: EstadoDeLlamada, duracionSeg?: number | null): string {
  switch (estado) {
    case 'RINGING':
      return 'Llamada entrante';
    case 'ANSWERING':
    case 'ACCEPTED':
      return 'Llamada en curso';
    case 'ENDED':
      return duracionSeg ? `Llamada contestada · ${duracionDeLlamada(duracionSeg)}` : 'Llamada contestada';
    case 'REJECTED':
      return 'Llamada rechazada';
    case 'MISSED':
      return 'Llamada no atendida';
  }
}

import type { Presence } from '../../generated/prisma/client.js';

export interface AdvisorCandidate {
  userId: string;
  presence: Presence;
  attentionScore: number;
}

export interface PickOptions {
  /** Conversaciones abiertas por asesor */
  load: Map<string, number>;
  /** Último asesor que recibió una conversación (para el turno rotativo) */
  lastAssignedUserId?: string | null;
  /** Asesores que no pueden recibirla (p. ej. quien dejó vencer el SLA) */
  exclude?: string[];
  /** Bajo este puntaje de atención un asesor recibe menos leads nuevos */
  scoreThreshold?: number;
}

/**
 * Reparto por turno, carga y puntaje de atención (PDF: «Si el asesor no responde a tiempo»).
 * Solo asesores conectados. Quien tiene el puntaje bajo el umbral pasa al final de la fila.
 * Entre iguales, menos carga primero y luego el turno rotativo.
 */
export function pickAdvisor(candidates: AdvisorCandidate[], opts: PickOptions): string | null {
  const threshold = opts.scoreThreshold ?? 60;
  const online = candidates.filter((c) => c.presence === 'ONLINE' && !opts.exclude?.includes(c.userId));
  if (!online.length) return null;

  // Orden estable por userId para que el turno rotativo sea predecible.
  const ordered = [...online].sort((a, b) => a.userId.localeCompare(b.userId));
  const lastIdx = opts.lastAssignedUserId ? ordered.findIndex((c) => c.userId === opts.lastAssignedUserId) : -1;
  const rotation = (c: AdvisorCandidate) => {
    const idx = ordered.indexOf(c);
    return (idx - lastIdx - 1 + ordered.length) % ordered.length;
  };

  const ranked = [...ordered].sort((a, b) => {
    const lowA = a.attentionScore < threshold ? 1 : 0;
    const lowB = b.attentionScore < threshold ? 1 : 0;
    if (lowA !== lowB) return lowA - lowB;
    const loadDiff = (opts.load.get(a.userId) ?? 0) - (opts.load.get(b.userId) ?? 0);
    if (loadDiff !== 0) return loadDiff;
    return rotation(a) - rotation(b);
  });
  return ranked[0].userId;
}

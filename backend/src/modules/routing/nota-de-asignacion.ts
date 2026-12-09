export type MotivoDeAsignacion = 'ROUND_ROBIN' | 'MANUAL' | 'SLA_BREACH' | 'HANDOFF' | 'COVERAGE';

export interface DatosDeAsignacion {
  motivo: MotivoDeAsignacion;
  /** Quién tenía el chat (null = nadie). */
  antes: string | null;
  /** Quién lo tiene ahora (null = nadie). */
  despues: string | null;
  /** Quién hizo el cambio a mano (solo en asignaciones manuales). */
  actor: string | null;
  /** Nombre por id de usuario. */
  nombre: (id: string) => string;
}

/**
 * El texto de la nota del sistema que queda en el chat cuando cambia quién lo atiende, o null si no hay que dejar nota:
 * no cambió nadie, o fue el reparto automático de un chat nuevo (sería una nota en cada chat que entra).
 */
export function textoDeAsignacion(d: DatosDeAsignacion): string | null {
  if (d.antes === d.despues) return null;
  const antes = d.antes ? d.nombre(d.antes) : null;
  const despues = d.despues ? d.nombre(d.despues) : null;

  if (d.motivo === 'MANUAL') {
    const quien = d.actor ? d.nombre(d.actor) : 'Alguien del equipo';
    if (!d.despues) return `↩️ ${quien} dejó el chat sin asignar${antes ? ` (lo tenía ${antes})` : ''}.`;
    if (d.actor && d.actor === d.despues) return antes ? `🙋 ${quien} tomó el chat que tenía ${antes}.` : `🙋 ${quien} se asignó el chat.`;
    return antes ? `🔁 ${quien} cambió el chat de ${antes} a ${despues}.` : `👤 ${quien} asignó el chat a ${despues}.`;
  }

  // Cambios automáticos: solo cuando de verdad pasa de una persona a otra.
  if (!antes || !despues) return null;
  if (d.motivo === 'SLA_BREACH') return `⏱️ El chat pasó de ${antes} a ${despues} por demora en responder.`;
  if (d.motivo === 'COVERAGE') return `🔁 El chat pasó de ${antes} a ${despues} por cobertura.`;
  return `🔁 El chat pasó de ${antes} a ${despues}.`;
}

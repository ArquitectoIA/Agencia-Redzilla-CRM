/** Lo que `list`, `get` y el aviso en vivo muestran de una difusión: los seis números, los pendientes y sus porcentajes. */
export interface CounterColumns {
  recipientsCount: number;
  pendingCount: number;
  sentCount: number;
  deliveredCount: number;
  readCount: number;
  failedCount: number;
  repliedCount: number;
}

/** Las columnas que hay que leer de `Broadcast` para armar los contadores (sin tocar filas de destinatarios). */
export const counterSelect = {
  recipientsCount: true,
  pendingCount: true,
  sentCount: true,
  deliveredCount: true,
  readCount: true,
  failedCount: true,
  repliedCount: true,
} as const;

export interface Counters {
  recipients: number;
  sent: number;
  delivered: number;
  read: number;
  failed: number;
  replied: number;
  pending: number;
}

export type Percentages = Record<'sent' | 'delivered' | 'read' | 'failed' | 'replied', number>;

/** Un porcentaje de los destinatarios con un decimal; sin destinatarios, 0. Nunca pasa de 100 ni baja de 0. */
export function percentOf(part: number, total: number): number {
  if (!(total > 0) || !(part > 0)) return 0;
  return Math.min(100, Math.round((part / total) * 1000) / 10);
}

/** Los contadores de la difusión tal como están guardados. `pending` nunca sale negativo, aunque la columna lo esté. */
export function countersOf(row: CounterColumns): Counters {
  return {
    recipients: row.recipientsCount,
    sent: row.sentCount,
    delivered: row.deliveredCount,
    read: row.readCount,
    failed: row.failedCount,
    replied: row.repliedCount,
    pending: Math.max(0, row.pendingCount),
  };
}

/** Cada número sobre el total de destinatarios. De los fallidos solo cantidad y porcentaje: nada más (M35). */
export function percentagesOf(c: Pick<Counters, 'recipients' | 'sent' | 'delivered' | 'read' | 'failed' | 'replied'>): Percentages {
  return {
    sent: percentOf(c.sent, c.recipients),
    delivered: percentOf(c.delivered, c.recipients),
    read: percentOf(c.read, c.recipients),
    failed: percentOf(c.failed, c.recipients),
    replied: percentOf(c.replied, c.recipients),
  };
}

/**
 * A quién llega el aviso en vivo de una difusión (R4): solo a quien puede verla. Propietario y administrador con acceso, y el
 * gerente con permiso, ven todas las de la cuenta; el asesor solo las que creó él. `members` ya viene acotado a la cuenta y
 * a quien tiene permiso de difusiones.
 */
export function viewersOf(members: { userId: string; role: string }[], createdById: string): string[] {
  return [...new Set(members.filter((m) => m.role !== 'VIEWER' && (m.role !== 'ADVISOR' || m.userId === createdById)).map((m) => m.userId))];
}

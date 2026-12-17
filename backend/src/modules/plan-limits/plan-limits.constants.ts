/** A5 · Límites del plan: las tres cosas que se cuentan y las reglas que comparten backend y avisos. */
export const LIMIT_KEYS = ['channels', 'users', 'contacts'] as const;
export type LimitKey = (typeof LIMIT_KEYS)[number];

/** Topes del Básico cuando el plan no tiene fila en `PlanLimit` (la migración siembra la del Básico con estos mismos valores). */
export const TOPES_POR_DEFECTO = { maxChannels: 1, maxUsers: 3, maxActiveContacts: 5000 } as const;

/** A6 · Precio mensual del Básico cuando su fila no trae precio: el que se cobra desde A3. Cualquier otro plan sin precio queda «por definir». */
export const PRECIO_BASICO_POR_DEFECTO = 80_000;

/** Un contacto es «activo» si se creó o tuvo conversación en los últimos 90 días. */
export const DIAS_CONTACTO_ACTIVO = 90;
/** Desde este porcentaje de uso se avisa. */
export const PORCENTAJE_AVISO = 80;

/** Evento (EventEmitter2) que se emite una sola vez cuando un límite llega al 80 %; lo escucha el aviso push. */
export const LIMITE_AL_80 = 'plan.limit_warning';
export interface LimiteAl80Evento {
  accountId: string;
  key: LimitKey;
  used: number;
  max: number;
}

export const ETIQUETA: Record<LimitKey, { singular: string; plural: string }> = {
  channels: { singular: 'número de WhatsApp', plural: 'números de WhatsApp' },
  users: { singular: 'persona del equipo', plural: 'personas del equipo' },
  contacts: { singular: 'contacto activo', plural: 'contactos activos' },
};

export type NivelDeUso = 'ok' | 'warning' | 'full';

export function nivelDeUso(used: number, max: number): NivelDeUso {
  // Un tope de 0 no deja agregar nada: se ve lleno, no sano.
  if (max <= 0 || used >= max) return 'full';
  if ((used * 100) / max >= PORCENTAJE_AVISO) return 'warning';
  return 'ok';
}

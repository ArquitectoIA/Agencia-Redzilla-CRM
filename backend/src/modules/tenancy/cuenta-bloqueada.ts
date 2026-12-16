/**
 * Cuenta bloqueada por falta de pago (A4). Es LA regla del servidor: la usan el guardia de acceso, la IA, los flujos,
 * las secuencias, las difusiones y los recordatorios. No hay otra copia.
 *
 * Se calcula con la fecha, sin proceso que la marque: la cuenta se bloquea sola el mismo día del vencimiento y, al pagar
 * (la fecha nueva queda en el futuro), vuelve sola. Sin fecha, la cuenta nunca se bloquea. No se escribe nada en la base.
 * No es lo mismo que `status = SUSPENDED` (eso lo decide el equipo a mano y lo cierra todo).
 */
export function planVencido(planVenceEl: Date | null | undefined, ahora: Date = new Date()): boolean {
  return !!planVenceEl && planVenceEl.getTime() <= ahora.getTime();
}

/** Filtro de Prisma para `account`: solo cuentas al día (sin fecha, o con fecha todavía por llegar). */
export function cuentaAlDia(ahora: Date = new Date()) {
  return { OR: [{ planVenceEl: null }, { planVenceEl: { gt: ahora } }] };
}

export const CUENTA_BLOQUEADA = 'CUENTA_BLOQUEADA';
export const MENSAJE_CUENTA_BLOQUEADA = 'Tu cuenta está bloqueada por falta de pago. Paga tu suscripción para volver a usar Redzy.';

/** Lo mínimo de la base que la función necesita: así la usa cualquier módulo con su propio acceso, sin repetir la regla. */
interface ConCuentas {
  account: { findUnique(args: { where: { id: string }; select: { planVenceEl: true } }): PromiseLike<{ planVenceEl: Date | null } | null> };
}

/** ¿La cuenta venció sin pago? Una sola lectura de la fecha. Una cuenta que no existe no cuenta como bloqueada (otras reglas la rechazan). */
export async function estaBloqueada(db: ConCuentas, accountId: string, ahora: Date = new Date()): Promise<boolean> {
  const cuenta = await db.account.findUnique({ where: { id: accountId }, select: { planVenceEl: true } });
  return planVencido(cuenta?.planVenceEl, ahora);
}

/**
 * De las cuentas dadas, las que están vencidas: sirve para filtrar tablas que no tienen relación con la cuenta. Se pregunta solo por las
 * cuentas que tienen algo pendiente, así la consulta no crece con todas las demos abandonadas.
 */
export async function cuentasBloqueadas(db: { account: { findMany(args: { where: { id: { in: string[] }; planVenceEl: { lte: Date } }; select: { id: true } }): PromiseLike<{ id: string }[]> } }, entre: string[], ahora: Date = new Date()): Promise<string[]> {
  if (!entre.length) return [];
  return (await db.account.findMany({ where: { id: { in: entre }, planVenceEl: { lte: ahora } }, select: { id: true } })).map((a) => a.id);
}

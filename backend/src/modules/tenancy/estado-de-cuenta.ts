import { planVencido } from './cuenta-bloqueada.js';

/**
 * A6 · Estado de una cuenta para el panel «Empresas». Es una sola regla del servidor (la web no la repite):
 * - SUSPENDIDA: el equipo la cortó a mano (`status = SUSPENDED`). Cierra la app y la API pública; manda sobre todo lo demás.
 * - VENCIDA: la fecha de renovación llegó. Es la cuenta «bloqueada por falta de pago» de A4: puede entrar a pagar.
 * - EN_PRUEBA: plan Demo con fecha por llegar.
 * - ACTIVA: cualquier otro plan al día (o sin fecha).
 */
export type EstadoDeCuenta = 'EN_PRUEBA' | 'ACTIVA' | 'VENCIDA' | 'SUSPENDIDA';

const DIA_MS = 86_400_000;
const limpio = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

export function estadoDeCuenta(cuenta: { status: string; plan: string; planVenceEl: Date | null }, ahora: Date = new Date()): { estado: EstadoDeCuenta; diasRestantes: number | null } {
  const vencida = planVencido(cuenta.planVenceEl, ahora);
  // Días que le quedan, contados como el contador de la prueba (A2): un día a medias cuenta como uno. Sin fecha, nada que contar.
  const diasRestantes = !cuenta.planVenceEl ? null : vencida ? 0 : Math.ceil((cuenta.planVenceEl.getTime() - ahora.getTime()) / DIA_MS);
  if (cuenta.status === 'SUSPENDED') return { estado: 'SUSPENDIDA', diasRestantes };
  if (vencida) return { estado: 'VENCIDA', diasRestantes };
  return { estado: limpio(cuenta.plan) === 'demo' ? 'EN_PRUEBA' : 'ACTIVA', diasRestantes };
}

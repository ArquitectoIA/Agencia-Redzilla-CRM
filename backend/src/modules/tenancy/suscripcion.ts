/** Lo que cambia en la cuenta cuando se confirma un pago de suscripción (A3). Funciones puras: se prueban sin base de datos. */

/** Suma meses de calendario; si el mes de llegada es más corto, cae en su último día (31 de enero + 1 mes = 28 de febrero). */
export function sumarMeses(fecha: Date, meses: number): Date {
  const r = new Date(fecha.getTime());
  const dia = r.getUTCDate();
  r.setUTCDate(1);
  r.setUTCMonth(r.getUTCMonth() + meses);
  const ultimo = new Date(Date.UTC(r.getUTCFullYear(), r.getUTCMonth() + 1, 0)).getUTCDate();
  r.setUTCDate(Math.min(dia, ultimo));
  return r;
}

const limpio = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

/**
 * Plan y periodo que deja un pago aprobado. La demo pasa a «Básico» y cuenta desde hoy; un plan al día se renueva desde su
 * fecha de corte (no se pierden días ya pagados); uno vencido o sin fecha cuenta desde hoy.
 */
export function periodoDePago(cuenta: { plan: string; planVenceEl: Date | null }, meses: number, ahora: Date) {
  const esDemo = limpio(cuenta.plan) === 'demo';
  const alDia = !esDemo && cuenta.planVenceEl !== null && cuenta.planVenceEl.getTime() > ahora.getTime();
  const desde = alDia ? cuenta.planVenceEl! : ahora;
  return { plan: esDemo ? 'Básico' : cuenta.plan, desde, hasta: sumarMeses(desde, meses) };
}

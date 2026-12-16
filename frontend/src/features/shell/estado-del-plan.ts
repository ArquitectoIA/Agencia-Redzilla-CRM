import { esPlanDemo } from "./planes";

/** Cómo está la cuenta: en demo gratuita, al día, cerca de la renovación o suspendida por falta de pago. */
export type EstadoDelPlan = "demo" | "activo" | "vence" | "suspendido";

/** El aviso amarillo empieza 3 días antes de la renovación. Sin pago, la cuenta se bloquea el mismo día del vencimiento (A4): no hay días de gracia. */
export const DIAS_DE_AVISO = 3;
const DIA_MS = 86_400_000;

/**
 * Semáforo de la cuenta a partir de su plan y la fecha de renovación que fija el panel central.
 * DEMO (rojo de la marca): dura 5 días y, vencida, queda suspendida hasta elegir un plan y pagar.
 * Plan de pago: sin fecha, al día. Faltan más de 3 días: al día (verde). Del día 3 antes hasta el vencimiento: por vencer (amarillo).
 * Llegada la fecha de renovación sin pago: bloqueado (rojo), igual que en el servidor (A4).
 */
export function estadoDelPlan(plan: string | undefined, venceEl: string | null | undefined, ahora = Date.now()): { estado: EstadoDelPlan; dias: number | null } {
  const demo = esPlanDemo(plan);
  const dias = venceEl ? Math.ceil((Date.parse(venceEl) - ahora) / DIA_MS) : NaN;
  if (Number.isNaN(dias)) return { estado: demo ? "demo" : "activo", dias: null };
  if (demo) return { estado: dias > 0 ? "demo" : "suspendido", dias };
  if (dias > DIAS_DE_AVISO) return { estado: "activo", dias };
  // A4: llegada la fecha sin pago, bloqueada el mismo día (misma regla que el servidor: sin días de gracia).
  if (dias > 0) return { estado: "vence", dias };
  return { estado: "suspendido", dias };
}

/** A2 · Duración de la prueba gratuita (la misma que fija el servidor al crear la cuenta). No confundir con DIAS_DE_AVISO, que es el aviso amarillo de los planes de pago. */
export const DIAS_DE_PRUEBA = 5;

/** Texto de la pastilla de la prueba: «Te quedan 3 días», «Te queda 1 día» o «Prueba vencida». `null` si la cuenta no está en prueba. */
export function textoDelContador(plan: string | undefined, venceEl: string | null | undefined, ahora = Date.now()): string | null {
  if (!esPlanDemo(plan)) return null;
  const { dias } = estadoDelPlan(plan, venceEl, ahora);
  if (dias === null) return null;
  if (dias <= 0) return "Prueba vencida";
  return dias === 1 ? "Te queda 1 día" : `Te quedan ${dias} días`;
}

import { esPlanDemo } from "./planes";

/** Cómo está la cuenta: en demo gratuita, al día, cerca de la renovación o suspendida por falta de pago. */
export type EstadoDelPlan = "demo" | "activo" | "vence" | "suspendido";

/** Días de gracia: el aviso amarillo empieza 3 días antes de la renovación y la suspensión llega 3 días después. */
export const DIAS_DE_AVISO = 3;
const DIA_MS = 86_400_000;

/**
 * Semáforo de la cuenta a partir de su plan y la fecha de renovación que fija el panel central.
 * DEMO (rojo de la marca): dura 5 días y, vencida, queda suspendida hasta elegir un plan y pagar.
 * Plan de pago: sin fecha, al día. Faltan más de 3 días: al día (verde). Del día 3 antes al día 3 después: por vencer (amarillo).
 * Pasados 3 días de la renovación: suspendido (rojo).
 */
export function estadoDelPlan(plan: string | undefined, venceEl: string | null | undefined, ahora = Date.now()): { estado: EstadoDelPlan; dias: number | null } {
  const demo = esPlanDemo(plan);
  const dias = venceEl ? Math.ceil((Date.parse(venceEl) - ahora) / DIA_MS) : NaN;
  if (Number.isNaN(dias)) return { estado: demo ? "demo" : "activo", dias: null };
  if (demo) return { estado: dias > 0 ? "demo" : "suspendido", dias };
  if (dias > DIAS_DE_AVISO) return { estado: "activo", dias };
  if (dias > -DIAS_DE_AVISO) return { estado: "vence", dias };
  return { estado: "suspendido", dias };
}

/** A2 · Duración de la prueba gratuita (la misma que fija el servidor al crear la cuenta). No confundir con DIAS_DE_AVISO, que es la gracia de los planes de pago. */
export const DIAS_DE_PRUEBA = 5;

/** Texto de la pastilla de la prueba: «Te quedan 3 días», «Te queda 1 día» o «Prueba vencida». `null` si la cuenta no está en prueba. */
export function textoDelContador(plan: string | undefined, venceEl: string | null | undefined, ahora = Date.now()): string | null {
  if (!esPlanDemo(plan)) return null;
  const { dias } = estadoDelPlan(plan, venceEl, ahora);
  if (dias === null) return null;
  if (dias <= 0) return "Prueba vencida";
  return dias === 1 ? "Te queda 1 día" : `Te quedan ${dias} días`;
}

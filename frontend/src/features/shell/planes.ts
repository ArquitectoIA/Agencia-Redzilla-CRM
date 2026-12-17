/** Planes de la plataforma. Los precios son mensuales, en pesos colombianos (COP). */

export type PlanDePago = "Básico" | "Profesional";

/**
 * Precio mensual de cada plan en COP. `null` = todavía sin definir (la página de Suscripción dice «Precio por definir»).
 * Cuando se definan, se escriben aquí y se ven en todas partes.
 */
export const PRECIO_MENSUAL_COP: Record<PlanDePago, number | null> = { Básico: 80_000, Profesional: null };

/** Cada cuánto se renueva el plan, y cuántos meses cubre cada pago. */
export const PERIODOS = [
  { value: "MENSUAL", label: "Mensual", meses: 1 },
  { value: "TRIMESTRAL", label: "Trimestral", meses: 3 },
  { value: "SEMESTRAL", label: "Semestral", meses: 6 },
  { value: "ANUAL", label: "Anual", meses: 12 },
] as const;

export const periodoDe = (valor?: string) => PERIODOS.find((p) => p.value === valor) ?? PERIODOS[0];

/** Quita tildes y mayúsculas para comparar nombres de plan escritos a mano. */
const limpio = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

export const esPlanDemo = (plan?: string) => limpio(plan ?? "") === "demo";

export function planDePago(plan?: string): PlanDePago | null {
  const p = limpio(plan ?? "");
  if (p.includes("profesional") || p === "pro") return "Profesional";
  if (p.includes("basic")) return "Básico";
  return null;
}

/** Lo que paga la cuenta por cada renovación, en COP: Demo es gratis; un plan sin precio definido dice «Por definir». */
export function valorDelPlan(plan: string, periodo?: string): string {
  if (esPlanDemo(plan)) return "Gratis";
  const clase = planDePago(plan);
  const mensual = clase ? PRECIO_MENSUAL_COP[clase] : null;
  return mensual === null ? "Por definir" : pesos(mensual * periodoDe(periodo).meses);
}

/**
 * A6 · Lo mismo que `valorDelPlan`, pero con los precios que edita el equipo (catálogo de planes). Mientras el catálogo carga, usa los de
 * arranque de arriba. Un plan sin precio dice «Por definir».
 */
export function valorConCatalogo(plan: string, periodo: string | undefined, catalogo: { plan: string; monthlyPriceCop: number | null }[] | undefined): string {
  if (esPlanDemo(plan) || !catalogo) return valorDelPlan(plan, periodo);
  // Se busca sin tildes ni mayúsculas, igual que el servidor: «Basico» es el Básico.
  const mensual = catalogo.find((p) => limpio(p.plan) === limpio(plan))?.monthlyPriceCop ?? (planDePago(plan) === "Básico" && !catalogo.some((p) => limpio(p.plan) === limpio(plan)) ? 80_000 : null);
  return mensual === null ? "Por definir" : pesos(mensual * periodoDe(periodo).meses);
}

export const pesos = (valor: number) => new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 0 }).format(valor);

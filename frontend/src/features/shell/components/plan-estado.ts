import type { EstadoDelPlan } from "../estado-del-plan";

/** Una sola palabra por estado: sencillo de leer de un vistazo. */
export const PALABRA_DEL_PLAN: Record<EstadoDelPlan, string> = { demo: "Demo", activo: "Activo", vence: "Vence", suspendido: "Suspendido" };

/** Semáforo: rojo de la marca en demo, verde al día, amarillo cerca de la renovación, rojo suspendido (borde y texto, sin fondo). */
/** Solo el color del texto (los nombres de clase van completos para que Tailwind los encuentre). */
export const TEXTO_DEL_PLAN: Record<EstadoDelPlan, string> = { demo: "text-brand", activo: "text-emerald-500", vence: "text-amber-400", suspendido: "text-red-500" };
/** Lo mismo, con prioridad, para pintar un ícono que su menú ya colorea. */
export const TEXTO_FORZADO_DEL_PLAN: Record<EstadoDelPlan, string> = { demo: "!text-brand", activo: "!text-emerald-500", vence: "!text-amber-400", suspendido: "!text-red-500" };

export const ESTILO_DEL_PLAN: Record<EstadoDelPlan, string> = {
  demo: "border-brand text-brand",
  activo: "border-emerald-500 text-emerald-500",
  vence: "border-amber-400 text-amber-400",
  suspendido: "border-red-500 text-red-500",
};

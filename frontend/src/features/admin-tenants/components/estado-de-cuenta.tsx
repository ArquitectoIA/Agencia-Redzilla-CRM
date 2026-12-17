import { Badge } from "@/components/ui/primitives";
import type { AdminAccount, EstadoDeCuenta } from "../api/admin.service";

/** A6 · Cómo se llama cada estado y de qué color se pinta. El servidor lo calcula (`estado`); aquí solo se muestra. */
export const ESTADOS: Record<EstadoDeCuenta, { etiqueta: string; tono: "info" | "success" | "warning" | "danger" }> = {
  EN_PRUEBA: { etiqueta: "En prueba", tono: "info" },
  ACTIVA: { etiqueta: "Activa", tono: "success" },
  VENCIDA: { etiqueta: "Vencida", tono: "warning" },
  SUSPENDIDA: { etiqueta: "Suspendida", tono: "danger" },
};

/** Las fechas de renovación se guardan a mediodía UTC: se muestran en UTC para que no cambien de día según la zona. */
export const fechaCorta = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleDateString("es-CO", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : "";

/** «Quedan 3 días», «Queda 1 día», «Venció hoy»… según el estado de la cuenta. */
export function textoDeDias(cuenta: Pick<AdminAccount, "estado" | "diasRestantes" | "planVenceEl">): string {
  if (cuenta.estado === "SUSPENDIDA") return "Suspendida a mano";
  if (cuenta.estado === "VENCIDA") return `Venció el ${fechaCorta(cuenta.planVenceEl)}`;
  if (cuenta.diasRestantes === null) return "Sin fecha de renovación";
  return cuenta.diasRestantes === 1 ? "Queda 1 día" : `Quedan ${cuenta.diasRestantes} días`;
}

/** La línea de la fecha: la prueba termina, un plan de pago se renueva, uno vencido ya pasó. */
export function textoDeRenovacion(cuenta: Pick<AdminAccount, "estado" | "planVenceEl">): string | null {
  if (!cuenta.planVenceEl || cuenta.estado === "VENCIDA") return null;
  return `${cuenta.estado === "EN_PRUEBA" ? "La prueba termina el" : "Renueva el"} ${fechaCorta(cuenta.planVenceEl)}`;
}

export function EstadoDeLaCuenta({ cuenta }: { cuenta: Pick<AdminAccount, "estado"> }) {
  const e = ESTADOS[cuenta.estado];
  return (
    <Badge tone={e.tono} data-testid="estado-cuenta" data-estado={cuenta.estado}>
      {e.etiqueta}
    </Badge>
  );
}

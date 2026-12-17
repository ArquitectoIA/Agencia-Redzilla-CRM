import { api } from "@/lib/api/client";

export type EstadoDelPago = "PENDING" | "APPROVED" | "REJECTED" | "MISMATCH";

/** Un pago de la suscripción tal como lo entrega la API: es el comprobante que ve la persona. */
export interface PagoDeSuscripcion {
  id: string;
  status: EstadoDelPago;
  amountCop: number;
  months: number;
  periodStart: string | null;
  periodEnd: string | null;
  paidAt: string | null;
  createdAt: string;
  failureReason: string | null;
}

export interface ResumenDeCobro {
  /** El precio de su plan; null si el plan todavía no tiene precio definido (A6). */
  precioMensualCop: number | null;
  meses: number;
  pagos: PagoDeSuscripcion[];
}

export type ClaveDeLimite = "channels" | "users" | "contacts";
export type NivelDeUso = "ok" | "warning" | "full";

/** A5 · Uso de un límite del plan: cuánto se usa, el tope y en qué nivel está (verde, desde el 80 %, lleno). */
export interface UsoDeLimite {
  key: ClaveDeLimite;
  used: number;
  max: number;
  percent: number;
  level: NivelDeUso;
}
export interface UsoDelPlan {
  plan: string;
  limits: UsoDeLimite[];
}

export const billingService = {
  limites: () => api.get<UsoDelPlan>("/billing/limits"),
  resumen: () => api.get<ResumenDeCobro>("/billing/subscription"),
  pago: (id: string) => api.get<PagoDeSuscripcion>(`/billing/payments/${id}`),
  pagar: () => api.post<{ id: string; url: string }>("/billing/checkout"),
};

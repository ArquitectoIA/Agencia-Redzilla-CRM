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
  precioMensualCop: number;
  meses: number;
  pagos: PagoDeSuscripcion[];
}

export const billingService = {
  resumen: () => api.get<ResumenDeCobro>("/billing/subscription"),
  pago: (id: string) => api.get<PagoDeSuscripcion>(`/billing/payments/${id}`),
  pagar: () => api.post<{ id: string; url: string }>("/billing/checkout"),
};

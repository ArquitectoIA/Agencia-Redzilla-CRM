"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { useSession } from "@/features/auth/store/session.store";
import { billingService, type PagoDeSuscripcion } from "../api/billing.service";

/** Precio y comprobantes de la cuenta. */
export function useResumenDeCobro() {
  const acc = useSession((s) => s.activeAccountId);
  return useQuery({ queryKey: ["billing", acc, "resumen"], queryFn: billingService.resumen, enabled: !!acc });
}

/** A5 · Uso de cada límite del plan de la cuenta (números, personas y contactos activos). */
export function useUsoDelPlan() {
  const acc = useSession((s) => s.activeAccountId);
  return useQuery({ queryKey: ["billing", acc, "limites"], queryFn: billingService.limites, enabled: !!acc });
}

/** Cada cuántos milisegundos se pregunta si Bold ya confirmó el pago, y hasta cuándo se insiste. */
export const CADA_MS = 2_000;
export const HASTA_MS = 90_000;

/**
 * El pago al que vuelve la persona desde Bold. Se pregunta cada 2 s hasta que el aviso firmado de Bold lo confirme o lo rechace:
 * la vuelta del navegador solo muestra el estado, nunca activa la cuenta.
 */
export function usePagoDeVuelta(id: string | null) {
  const acc = useSession((s) => s.activeAccountId);
  return useQuery<PagoDeSuscripcion>({
    queryKey: ["billing", acc, "pago", id],
    queryFn: () => billingService.pago(id!),
    enabled: !!acc && !!id,
    refetchInterval: (q) => (q.state.data && q.state.data.status !== "PENDING" ? false : CADA_MS),
    retry: false,
  });
}

/** «Pagar»: pide el pago a Bold y lleva a la persona a su página. */
export function usePagar() {
  return useMutation({
    mutationFn: billingService.pagar,
    onSuccess: ({ url }) => window.location.assign(url),
  });
}

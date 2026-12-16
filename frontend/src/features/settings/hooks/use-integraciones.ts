"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useSession } from "@/features/auth/store/session.store";
import { integracionesService } from "../api/integraciones.service";

export function useLlaves() {
  const acc = useSession((s) => s.activeAccountId);
  return useQuery({ queryKey: ["api-keys", acc], queryFn: integracionesService.llaves, enabled: !!acc });
}

export function useWebhooks() {
  const acc = useSession((s) => s.activeAccountId);
  return useQuery({ queryKey: ["webhooks", acc], queryFn: integracionesService.webhooks, enabled: !!acc });
}

export function useEventosWebhook() {
  const acc = useSession((s) => s.activeAccountId);
  return useQuery({ queryKey: ["webhook-events", acc], queryFn: integracionesService.eventos, enabled: !!acc, staleTime: 5 * 60_000 });
}

export function useEntregas(id: string | null) {
  const acc = useSession((s) => s.activeAccountId);
  return useQuery({ queryKey: ["webhook-deliveries", acc, id], queryFn: () => integracionesService.entregas(id!), enabled: !!acc && !!id });
}

/**
 * La llave y el secreto completos llegan en la respuesta de crear y el que llama los muestra una vez.
 * Aquí no se guardan: ni en el caché de consultas ni en el navegador.
 */
export function useIntegracionesMutations() {
  const qc = useQueryClient();
  const acc = useSession((s) => s.activeAccountId);
  const refrescar = (clave: string) => qc.invalidateQueries({ queryKey: [clave, acc] });
  const alFallar = (e: Error) => toast.error(e.message);
  return {
    crearLlave: useMutation({
      mutationFn: integracionesService.crearLlave,
      onSuccess: () => refrescar("api-keys"),
      onError: alFallar,
      gcTime: 0,
    }),
    revocarLlave: useMutation({
      mutationFn: integracionesService.revocarLlave,
      onSuccess: () => {
        refrescar("api-keys");
        toast.success("Llave revocada. Ya no funciona.");
      },
      onError: alFallar,
    }),
    crearWebhook: useMutation({
      mutationFn: integracionesService.crearWebhook,
      onSuccess: () => refrescar("webhooks"),
      onError: alFallar,
      gcTime: 0,
    }),
    cambiarWebhook: useMutation({
      mutationFn: (v: { id: string; data: Parameters<typeof integracionesService.cambiarWebhook>[1] }) => integracionesService.cambiarWebhook(v.id, v.data),
      onSuccess: () => refrescar("webhooks"),
      onError: alFallar,
    }),
    borrarWebhook: useMutation({
      mutationFn: integracionesService.borrarWebhook,
      onSuccess: () => {
        refrescar("webhooks");
        toast.success("Webhook borrado");
      },
      onError: alFallar,
    }),
    probarWebhook: useMutation({
      mutationFn: integracionesService.probarWebhook,
      onSuccess: (_r, id) => {
        refrescar("webhooks");
        qc.invalidateQueries({ queryKey: ["webhook-deliveries", acc, id] });
      },
      onError: alFallar,
    }),
  };
}

"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useSession } from "@/features/auth/store/session.store";
import { contactsService } from "../api/contacts.service";

const claves = {
  billing: (acc: string | null, id: string) => ["contacts", acc, "billing", id] as const,
  changes: (acc: string | null, id: string) => ["contacts", acc, "changes", id] as const,
};

/** Pagos y cobros del cliente: sus cobros recurrentes, lo que debe hoy y los pagos recibidos. */
export function useBilling(personId: string) {
  const acc = useSession((s) => s.activeAccountId);
  return useQuery({ queryKey: claves.billing(acc, personId), queryFn: () => contactsService.billing(personId), enabled: !!acc });
}

/** Registro de cambios de la ficha: quién cambió qué y cuándo. */
export function useChanges(personId: string, activo: boolean) {
  const acc = useSession((s) => s.activeAccountId);
  return useQuery({ queryKey: claves.changes(acc, personId), queryFn: () => contactsService.changes(personId), enabled: !!acc && activo });
}

export function useBillingMutations(personId: string) {
  const qc = useQueryClient();
  const acc = useSession((s) => s.activeAccountId);
  // Un cambio de cobros también cambia el registro de cambios.
  const refresh = () => {
    qc.invalidateQueries({ queryKey: claves.billing(acc, personId) });
    qc.invalidateQueries({ queryKey: claves.changes(acc, personId) });
  };
  const fail = (e: Error) => toast.error(e.message);
  return {
    create: useMutation({ mutationFn: (v: Parameters<typeof contactsService.createPlan>[1]) => contactsService.createPlan(personId, v), onSuccess: () => { refresh(); toast.success("Cobro agregado"); }, onError: fail }),
    update: useMutation({ mutationFn: (v: { planId: string } & Parameters<typeof contactsService.updatePlan>[2]) => contactsService.updatePlan(personId, v.planId, v), onSuccess: refresh, onError: fail }),
    remove: useMutation({ mutationFn: (planId: string) => contactsService.removePlan(personId, planId), onSuccess: () => { refresh(); toast.success("Cobro quitado"); }, onError: fail }),
    pay: useMutation({ mutationFn: (v: { planId: string } & Parameters<typeof contactsService.pay>[2]) => contactsService.pay(personId, v.planId, v), onSuccess: () => { refresh(); toast.success("Pago registrado"); }, onError: fail }),
    undo: useMutation({ mutationFn: (paymentId: string) => contactsService.undoPayment(personId, paymentId), onSuccess: () => { refresh(); toast.success("Pago deshecho"); }, onError: fail }),
  };
}

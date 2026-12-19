"use client";

import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, Textarea } from "@/components/ui/primitives";
import { Dialog } from "@/components/ui/overlays";
import { useSession } from "@/features/auth/store/session.store";
import { refreshSession } from "@/lib/api/client";
import { marcarEntradaSinChat } from "@/features/shell/entrada";
import { adminService } from "../api/admin.service";

/** Mínimo de letras del motivo: el servidor pide lo mismo (tenancy.schemas.ts). */
const MOTIVO_MINIMO = 5;

interface CuentaPorEntrar {
  id: string;
  name: string;
}

/**
 * G3 · Entrar a ver una cuenta ajena pide el motivo, que queda anotado con quién entró. Sirve a las dos puertas: el botón «Entrar» de
 * «Empresas» y el selector de cuenta de la barra lateral. Si la persona es miembro de la cuenta (la suya), entra directo.
 */
export function useEntrarACuenta(): { entrar: (cuenta: CuentaPorEntrar) => void; dialogo: ReactNode } {
  const router = useRouter();
  const qc = useQueryClient();
  const user = useSession((s) => s.user);
  const setActiveAccount = useSession((s) => s.setActiveAccount);
  const [cuenta, setCuenta] = useState<CuentaPorEntrar | null>(null);
  const [motivo, setMotivo] = useState("");

  const anotar = useMutation({
    mutationFn: (v: { id: string; motivo: string }) => adminService.enterAccount(v.id, v.motivo),
    onError: (e) => toast.error(e.message),
  });

  async function pasar(id: string) {
    // El operador entra a cualquier cuenta como propietario; la sesión trae la lista actualizada.
    if (!useSession.getState().user?.accounts.some((a) => a.id === id)) await refreshSession();
    setActiveAccount(id);
    qc.clear();
    marcarEntradaSinChat();
    router.push("/bandeja");
  }

  function entrar(c: CuentaPorEntrar) {
    const esMiembro = user?.accounts.some((a) => a.id === c.id && !a.porOperador);
    if (esMiembro) void pasar(c.id);
    else {
      setMotivo("");
      setCuenta(c);
    }
  }

  const listo = motivo.trim().length >= MOTIVO_MINIMO;
  const cerrar = () => setCuenta(null);
  const dialogo = cuenta ? (
    <Dialog
      open
      onOpenChange={(v) => !v && cerrar()}
      title="Entrar a ver la empresa"
      description={`Vas a entrar a «${cuenta.name}». Queda anotado con tu nombre y el motivo.`}
      className="max-sm:top-auto max-sm:bottom-0 max-sm:left-0 max-sm:max-h-[85dvh] max-sm:w-full max-sm:max-w-none max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-b-none max-sm:pb-[env(safe-area-inset-bottom)]"
    >
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (!listo || anotar.isPending) return;
          anotar.mutate({ id: cuenta.id, motivo: motivo.trim() }, { onSuccess: () => { cerrar(); void pasar(cuenta.id); } });
        }}
      >
        <Field label="Motivo" hint={`Mínimo ${MOTIVO_MINIMO} letras. Lo ve solo el equipo de Redzy.`}>
          <Textarea aria-label="Motivo" className="text-base" rows={3} maxLength={300} enterKeyHint="done" autoFocus value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ej.: revisar por qué no llegan los mensajes" />
        </Field>
        {/* Pegado al borde de la ventana: con el teclado abierto el botón principal no se pierde al desplazar. */}
        <div className="sticky bottom-0 -mx-6 -mb-4 flex flex-col-reverse gap-2 border-t border-border bg-surface px-6 py-3 sm:flex-row sm:justify-end">
          <Button type="button" className="h-11" onClick={cerrar}>
            Cancelar
          </Button>
          <Button type="submit" variant="primary" className="h-11" disabled={!listo} loading={anotar.isPending}>
            Entrar
          </Button>
        </div>
      </form>
    </Dialog>
  ) : null;

  return { entrar, dialogo };
}

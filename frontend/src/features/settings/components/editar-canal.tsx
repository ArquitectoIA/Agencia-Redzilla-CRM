"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/overlays";
import { Field, Input } from "@/components/ui/primitives";
import type { Channel } from "../api/settings.service";
import { useSettingsMutations } from "../hooks/use-settings";

export const AYUDA_CUENTA_MENSAJES = "En Meta: Configuración del negocio → Cuentas → Cuentas de mensajes. En cuentas antiguas es el mismo ID de la cuenta de WhatsApp (WABA).";

/** Cambiar la cuenta de mensajes o el token de un número ya conectado, sin borrar el canal ni sus chats. */
export function EditarCanal({ channel, onClose }: { channel: Channel | null; onClose: () => void }) {
  return (
    <Dialog open={!!channel} onOpenChange={(open) => !open && onClose()} title="Editar canal" description={channel?.name}>
      {/* El contenido se desmonta al cerrar: el token escrito no se conserva. */}
      {channel ? <Formulario channel={channel} onClose={onClose} /> : null}
    </Dialog>
  );
}

function Formulario({ channel, onClose }: { channel: Channel; onClose: () => void }) {
  const { updateChannel } = useSettingsMutations();
  const [wabaId, setWabaId] = useState(channel.wabaId ?? "");
  const [accessToken, setAccessToken] = useState("");
  // Solo viaja lo que cambió: el servidor conserva lo demás.
  const cambios = {
    ...(wabaId.trim() && wabaId.trim() !== channel.wabaId ? { wabaId: wabaId.trim() } : {}),
    ...(accessToken.trim() ? { accessToken: accessToken.trim() } : {}),
  };
  // Si ya había un ID, no se puede dejar vacío; lo que se escriba son solo números (el servidor lo exige).
  const idInvalido = wabaId.trim() ? !/^\d{1,32}$/.test(wabaId.trim()) && wabaId.trim() !== channel.wabaId : Boolean(channel.wabaId);
  const noSePuede = idInvalido || !Object.keys(cambios).length;
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (noSePuede || updateChannel.isPending) return;
        updateChannel.mutate(
          { id: channel.id, ...cambios },
          {
            onSuccess: () => {
              toast.success("Canal actualizado");
              onClose();
            },
          },
        );
      }}
    >
      <Field label="ID de la cuenta de mensajes" hint={AYUDA_CUENTA_MENSAJES}>
        <Input aria-label="ID de la cuenta de mensajes" inputMode="numeric" autoComplete="off" aria-invalid={idInvalido} value={wabaId} onChange={(e) => setWabaId(e.target.value)} />
      </Field>
      {idInvalido ? <p role="alert" className="text-[12px] text-danger">El ID de la cuenta de mensajes son solo números.</p> : null}
      <Field label="Token de acceso nuevo" hint="Déjalo vacío para conservar el actual. Se guarda cifrado.">
        <Input aria-label="Token de acceso nuevo" type="password" autoComplete="new-password" value={accessToken} onChange={(e) => setAccessToken(e.target.value)} />
      </Field>
      <div className="flex justify-end">
        <Button type="submit" variant="primary" loading={updateChannel.isPending} disabled={noSePuede}>
          Guardar cambios
        </Button>
      </div>
    </form>
  );
}

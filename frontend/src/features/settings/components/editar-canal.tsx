"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/overlays";
import { Field, Input } from "@/components/ui/primitives";
import type { Channel } from "../api/settings.service";
import { useSettingsMutations } from "../hooks/use-settings";

export const AYUDA_CUENTA_MENSAJES = "En Meta: Configuración del negocio → Cuentas → Cuentas de mensajes. En cuentas antiguas es el mismo ID de la cuenta de WhatsApp (Meta la llama WABA).";

/** Un número de WhatsApp conectado con Meta: el único que tiene cuenta de mensajes y token. */
export const esNumeroReal = (c: Channel) => c.type === "WHATSAPP" && !c.settings?.simulated;

/** Cambiar el nombre de un canal y, si es un número real, su cuenta de mensajes o su token, sin borrar el canal ni sus chats. */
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
  const [name, setName] = useState(channel.name);
  const [wabaId, setWabaId] = useState(channel.wabaId ?? "");
  const [accessToken, setAccessToken] = useState("");
  // Solo viaja lo que cambió: el servidor conserva lo demás.
  const cambios = {
    ...(name.trim() !== channel.name ? { name: name.trim() } : {}),
    ...(wabaId.trim() && wabaId.trim() !== channel.wabaId ? { wabaId: wabaId.trim() } : {}),
    ...(accessToken.trim() ? { accessToken: accessToken.trim() } : {}),
  };
  // Si ya había un ID, no se puede dejar vacío; lo que se escriba son solo números (el servidor lo exige).
  const idInvalido = wabaId.trim() ? !/^\d{1,32}$/.test(wabaId.trim()) && wabaId.trim() !== channel.wabaId : Boolean(channel.wabaId);
  const nombreInvalido = name.trim().length < 2;
  const real = esNumeroReal(channel);
  const noSePuede = idInvalido || nombreInvalido || !Object.keys(cambios).length;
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
      <Field label="Nombre" hint="Así lo ve tu equipo en la bandeja.">
        <Input aria-label="Nombre del canal" aria-invalid={nombreInvalido} value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
      {nombreInvalido ? <p role="alert" className="text-[12px] text-danger">Escribe un nombre de al menos 2 letras.</p> : null}
      {real ? (
        <>
      <Field label="ID de la cuenta de mensajes" hint={AYUDA_CUENTA_MENSAJES}>
        <Input aria-label="ID de la cuenta de mensajes" inputMode="numeric" autoComplete="off" aria-invalid={idInvalido} value={wabaId} onChange={(e) => setWabaId(e.target.value)} />
      </Field>
      {idInvalido ? <p role="alert" className="text-[12px] text-danger">El ID de la cuenta de mensajes son solo números.</p> : null}
      <Field label="Token de acceso nuevo" hint="Déjalo vacío para conservar el actual. Se guarda cifrado.">
        <Input aria-label="Token de acceso nuevo" type="password" autoComplete="new-password" value={accessToken} onChange={(e) => setAccessToken(e.target.value)} />
      </Field>
        </>
      ) : null}
      <div className="flex justify-end">
        <Button type="submit" variant="primary" loading={updateChannel.isPending} disabled={noSePuede}>
          Guardar cambios
        </Button>
      </div>
    </form>
  );
}

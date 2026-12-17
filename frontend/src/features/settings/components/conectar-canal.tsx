"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/overlays";
import { Aviso, Field, Input, Select, Switch } from "@/components/ui/primitives";
import { useActiveAccount } from "@/features/auth/store/session.store";
import type { ChannelType } from "@/features/inbox/types";
import { useNumeroSoporte } from "@/features/shell/hooks/use-numero-soporte";
import { enlaceDeAyuda } from "@/features/shell/soporte";
import { useSettingsMutations } from "../hooks/use-settings";
import { AYUDA_CUENTA_MENSAJES } from "./editar-canal";

/** Conectar un canal nuevo: un número de WhatsApp (real o de prueba) o el chat web. */
export function ConectarCanal({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()} title="Conectar un canal" description="Un número de WhatsApp con su ID y token de Meta, un número de prueba o el chat de tu página web.">
      {/* El contenido se desmonta al cerrar: el token escrito no se conserva. */}
      <Formulario onClose={onClose} />
    </Dialog>
  );
}

function Formulario({ onClose }: { onClose: () => void }) {
  const { createChannel } = useSettingsMutations();
  const cuenta = useActiveAccount();
  const numeroSoporte = useNumeroSoporte();
  const [form, setForm] = useState({ type: "WHATSAPP" as ChannelType, name: "", externalId: "", wabaId: "", displayIdentifier: "", accessToken: "", simulated: false });
  // Los avisos de cada campo salen después del primer intento: antes sería regañar por no haber terminado.
  const [intentado, setIntentado] = useState(false);
  const cambiar = (parte: Partial<typeof form>) => setForm((f) => ({ ...f, ...parte }));
  const real = form.type === "WHATSAPP" && !form.simulated;
  // Las mismas reglas del servidor, para avisar sin esperar su respuesta.
  const errores = {
    name: form.name.trim().length < 2 ? "Escribe un nombre de al menos 2 letras." : null,
    externalId: real && !form.externalId.trim() ? "Falta el ID del número de teléfono." : null,
    wabaId: real && form.wabaId.trim() && !/^\d{1,32}$/.test(form.wabaId.trim()) ? "El ID de la cuenta de mensajes son solo números." : null,
    accessToken: real && !form.accessToken.trim() ? "Falta el token de acceso." : null,
  };
  const hayErrores = Object.values(errores).some(Boolean);
  const error = (campo: keyof typeof errores) => (intentado && errores[campo] ? <p role="alert" className="mt-1 text-[12px] text-danger">{errores[campo]}</p> : null);
  const invalido = (campo: keyof typeof errores) => intentado && Boolean(errores[campo]);
  return (
    <form
      noValidate
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        setIntentado(true);
        if (hayErrores || createChannel.isPending) return;
        createChannel.mutate(
          {
            type: form.type,
            name: form.name.trim(),
            simulated: form.type === "WHATSAPP" ? form.simulated : false,
            ...(form.type === "WHATSAPP" && form.displayIdentifier.trim() ? { displayIdentifier: form.displayIdentifier.trim() } : {}),
            ...(real ? { externalId: form.externalId.trim(), accessToken: form.accessToken.trim(), ...(form.wabaId.trim() ? { wabaId: form.wabaId.trim() } : {}) } : {}),
          },
          { onSuccess: onClose },
        );
      }}
    >
      {/* Esta ventana tapa las barras donde está «Ayuda»: el enlace va también aquí. */}
      <a href={enlaceDeAyuda(cuenta?.name, numeroSoporte)} target="_blank" rel="noopener noreferrer" className="flex min-h-11 items-center text-[13px] font-medium text-brand underline-offset-4 hover:underline">
        ¿Necesitas ayuda para conectar?
      </a>
      <Field label="Tipo de canal">
        <Select aria-label="Tipo de canal" value={form.type} onChange={(e) => cambiar({ type: e.target.value as ChannelType })}>
          <option value="WHATSAPP">WhatsApp</option>
          <option value="WEBCHAT">Chat web</option>
        </Select>
      </Field>
      <Field label="Nombre" hint="Así lo verá tu equipo en la bandeja.">
        <Input aria-label="Nombre del canal" aria-invalid={invalido("name")} value={form.name} onChange={(e) => cambiar({ name: e.target.value })} placeholder="WhatsApp Ventas" />
        {error("name")}
      </Field>
      {form.type === "WHATSAPP" ? (
        <>
          <Field label="Número visible (opcional)">
            <Input aria-label="Número visible" inputMode="tel" value={form.displayIdentifier} onChange={(e) => cambiar({ displayIdentifier: e.target.value })} placeholder="+57 300 000 0000" />
          </Field>
          <div className="flex items-start gap-3 rounded-xl bg-surface-2 px-3 py-2.5">
            <Switch checked={form.simulated} onCheckedChange={(v) => cambiar({ simulated: v })} label="Número de prueba" />
            <p className="text-[13px]">
              <span className="font-medium">Número de prueba</span>
              <span className="block text-[12px] text-muted">Para practicar con el simulador. No se conecta con Meta ni envía mensajes reales.</span>
            </p>
          </div>
          {real ? (
            <>
              <Field label="ID del número de teléfono" hint="En Meta: WhatsApp → Configuración de la API → «Identificador del número de teléfono».">
                <Input aria-label="ID del número de teléfono" inputMode="numeric" autoComplete="off" aria-invalid={invalido("externalId")} value={form.externalId} onChange={(e) => cambiar({ externalId: e.target.value })} />
                {error("externalId")}
              </Field>
              <Field label="ID de la cuenta de mensajes (opcional)" hint={AYUDA_CUENTA_MENSAJES}>
                <Input aria-label="ID de la cuenta de mensajes" inputMode="numeric" autoComplete="off" aria-invalid={invalido("wabaId")} value={form.wabaId} onChange={(e) => cambiar({ wabaId: e.target.value })} />
                {error("wabaId")}
              </Field>
              <Field label="Token de acceso" hint="Se guarda cifrado y no se vuelve a mostrar.">
                <Input aria-label="Token de acceso" type="password" autoComplete="new-password" aria-invalid={invalido("accessToken")} value={form.accessToken} onChange={(e) => cambiar({ accessToken: e.target.value })} />
                {error("accessToken")}
              </Field>
            </>
          ) : null}
        </>
      ) : null}
      {createChannel.error ? <Aviso>No se pudo conectar. {createChannel.error.message}</Aviso> : null}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onClose}>
          Cancelar
        </Button>
        <Button type="submit" variant="primary" loading={createChannel.isPending}>
          Conectar canal
        </Button>
      </div>
    </form>
  );
}

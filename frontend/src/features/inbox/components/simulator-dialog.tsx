"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/overlays";
import { Field, Input, Select, Switch, Textarea } from "@/components/ui/primitives";
import { useChannels } from "@/features/settings/hooks/use-settings";
import { inboxService } from "../api/inbox.service";

/** Herramienta de demo: inyecta un mensaje como si llegara por WhatsApp o el chat web. */
export function SimulatorDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const { data: channels } = useChannels();
  const [channelId, setChannelId] = useState("");
  const [name, setName] = useState("Cliente de prueba");
  const [phone, setPhone] = useState("300 555 0101");
  const [text, setText] = useState("Hola, vi su anuncio. ¿Cuánto cuesta el plan Pro?");
  const [fromAd, setFromAd] = useState(true);
  const [loading, setLoading] = useState(false);

  async function send() {
    const ch = channelId || channels?.[0]?.id;
    if (!ch) return toast.error("Conecta un canal primero");
    setLoading(true);
    try {
      await inboxService.simulateInbound({ channelId: ch, phone, name, text, fromAd: fromAd ? { headline: "Vende más por WhatsApp con IA" } : undefined });
      toast.success("Mensaje enviado al simulador", { description: "Llegará a la bandeja en segundos y el agente de IA responderá." });
      setText("");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Simular mensaje entrante"
      description="Pasa por el mismo flujo que un webhook real: identidad, bandeja, IA, reparto y SLA."
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cerrar
          </Button>
          <Button variant="primary" onClick={send} loading={loading} disabled={!text.trim()}>
            Enviar
          </Button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Canal" className="sm:col-span-2">
          <Select value={channelId} onChange={(e) => setChannelId(e.target.value)}>
            {channels?.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} {c.displayIdentifier ? `· ${c.displayIdentifier}` : ""}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Nombre">
          <Input value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="Teléfono" hint="Mismo teléfono = misma persona">
          <Input value={phone} onChange={(e) => setPhone(e.target.value)} />
        </Field>
        <Field label="Mensaje" className="sm:col-span-2">
          <Textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} />
        </Field>
        <label className="flex items-center gap-2 text-sm sm:col-span-2">
          <Switch checked={fromAd} onCheckedChange={setFromAd} label="Viene de un anuncio" /> Viene de un anuncio Click-to-WhatsApp
        </label>
      </div>
    </Dialog>
  );
}

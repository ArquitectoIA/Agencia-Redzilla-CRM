"use client";

import { useState } from "react";
import { ArrowLeft, SendHorizontal, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/overlays";
import { Badge, Field, Input, Skeleton } from "@/components/ui/primitives";
import { useConversationTemplates, useSendMessage } from "../hooks/use-inbox";
import { ARCHIVOS, revisarArchivo } from "../lib/plantilla-borrador";
import { initialValues, isComplete, slotLabel, templateText, type TemplateValues } from "../lib/plantillas";
import type { MessageTemplate } from "../types";
import { VistaPlantilla } from "./vista-plantilla";

interface Props {
  conversationId: string;
  firstName: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** Elegir una plantilla aprobada, ver el mensaje completo, llenar sus datos y enviarla. */
export function SelectorPlantillas({ open, onOpenChange, ...props }: Props) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="Plantillas" description="Mensajes aprobados por Meta para este número.">
      {/* El contenido se desmonta al cerrar: cada apertura empieza de cero. */}
      <Contenido {...props} onSent={() => onOpenChange(false)} />
    </Dialog>
  );
}

const ETIQUETA_ARCHIVO = { IMAGE: "Con imagen", VIDEO: "Con video", DOCUMENT: "Con documento" } as const;

function Contenido({ conversationId, firstName, onSent }: { conversationId: string; firstName: string; onSent: () => void }) {
  const { data: templates, isPending, error } = useConversationTemplates(conversationId, true);
  const send = useSendMessage(conversationId);
  const [selected, setSelected] = useState<MessageTemplate | null>(null);
  const [values, setValues] = useState<TemplateValues>({});
  const [archivo, setArchivo] = useState<File | null>(null);

  if (isPending) return <Skeleton className="h-24 w-full" />;
  if (error) return <p role="alert" className="text-sm text-danger">{error.message}</p>;
  if (!templates.length)
    return <p className="text-sm text-muted">No hay plantillas aprobadas para este número. Un propietario o administrador puede traerlas en Ajustes → Canales → «Actualizar plantillas».</p>;

  if (!selected)
    return (
      <ul className="space-y-2">
        {templates.map((t) => (
          <li key={t.id}>
            <button
              type="button"
              onClick={() => {
                setSelected(t);
                setArchivo(null);
                setValues(initialValues(t.structure, firstName));
              }}
              className="w-full rounded-xl border border-border p-3 text-left transition hover:border-brand/40 hover:bg-surface-2/60"
            >
              <span className="flex flex-wrap items-center gap-2">
                <span className="text-[13.5px] font-semibold break-all">{t.name}</span>
                <span className="text-[11px] text-muted">{t.language}</span>
                {t.category === "MARKETING" ? <Badge tone="warning">Promoción</Badge> : null}
                {t.structure.headerMedia ? <Badge tone="neutral">{ETIQUETA_ARCHIVO[t.structure.headerMedia]}{t.structure.needsMedia ? " · se elige al enviar" : ""}</Badge> : null}
              </span>
              <span className="mt-1 line-clamp-2 text-[13px] break-words text-muted">{t.structure.body}</span>
            </button>
          </li>
        ))}
      </ul>
    );

  const { structure } = selected;
  const tipoArchivo = structure.headerMedia;
  const errorDeArchivo = archivo && tipoArchivo ? revisarArchivo(tipoArchivo, archivo) : null;
  const listo = isComplete(structure, values) && !errorDeArchivo && !(structure.needsMedia && !archivo);
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!listo || send.isPending) return;
        send.mutate(
          { type: "TEMPLATE", templateId: selected.id, values, name: selected.name, body: templateText(structure, values), buttons: structure.buttons, clientId: crypto.randomUUID(), archivo: tipoArchivo ? archivo : null },
          { onSuccess: onSent },
        );
      }}
    >
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" size="sm" variant="ghost" onClick={() => setSelected(null)}>
          <ArrowLeft /> Otra plantilla
        </Button>
        <span className="text-[13px] font-semibold break-all">{selected.name}</span>
        {selected.category === "MARKETING" ? <Badge tone="warning">Promoción</Badge> : null}
      </div>

      <VistaPlantilla template={selected} values={values} archivo={archivo} />

      {tipoArchivo ? (
        <div>
          <label className="flex cursor-pointer flex-wrap items-center gap-2 rounded-xl border border-dashed border-border px-3 py-2.5 text-[13px] hover:bg-surface-2/60">
            <Upload className="size-4 shrink-0" />
            <span className="font-medium">{archivo ? "Cambiar archivo" : structure.needsMedia ? `Elegir ${ARCHIVOS[tipoArchivo].nombre.toLowerCase()} para este envío` : "Usar otro archivo solo en este envío"}</span>
            <span className="text-muted">{ARCHIVOS[tipoArchivo].ayuda}</span>
            <input
              type="file"
              aria-label="Archivo para este envío"
              className="sr-only"
              accept={ARCHIVOS[tipoArchivo].tipos.join(",")}
              onChange={(e) => {
                setArchivo(e.target.files?.[0] ?? null);
                e.target.value = "";
              }}
            />
          </label>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-[12px] break-all text-muted">
            {archivo ? `Elegido: ${archivo.name}` : structure.needsMedia ? "Esta plantilla no tiene archivo fijo: elige el que va en este envío." : `Se envía el archivo fijo: ${selected.media?.fileName ?? ""}`}
            {archivo && !structure.needsMedia ? (
              <button type="button" className="font-medium text-brand underline" onClick={() => setArchivo(null)}>
                Volver al archivo fijo
              </button>
            ) : null}
          </p>
          {errorDeArchivo ? <p role="alert" className="mt-1 text-[12px] text-danger">{errorDeArchivo}</p> : null}
        </div>
      ) : null}

      {structure.slots.map((slot) => (
        <Field key={slot.key} label={slotLabel(slot)}>
          <Input aria-label={slotLabel(slot)} value={values[slot.key] ?? ""} maxLength={1024} onChange={(e) => setValues((v) => ({ ...v, [slot.key]: e.target.value }))} />
        </Field>
      ))}

      <div className="flex justify-end">
        <Button type="submit" variant="primary" loading={send.isPending} disabled={!listo}>
          <SendHorizontal /> Enviar plantilla
        </Button>
      </div>
    </form>
  );
}

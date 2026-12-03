"use client";

import { useState } from "react";
import { ArrowLeft, SendHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/overlays";
import { Badge, Field, Input, Skeleton } from "@/components/ui/primitives";
import { useConversationTemplates, useSendMessage } from "../hooks/use-inbox";
import { fillText, initialValues, isComplete, slotLabel, templateText, type TemplateValues } from "../lib/plantillas";
import type { MessageTemplate } from "../types";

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

function Contenido({ conversationId, firstName, onSent }: { conversationId: string; firstName: string; onSent: () => void }) {
  const { data: templates, isPending, error } = useConversationTemplates(conversationId, true);
  const send = useSendMessage(conversationId);
  const [selected, setSelected] = useState<MessageTemplate | null>(null);
  const [values, setValues] = useState<TemplateValues>({});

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
                setValues(initialValues(t.structure, firstName));
              }}
              className="w-full rounded-xl border border-border p-3 text-left transition hover:border-brand/40 hover:bg-surface-2/60"
            >
              <span className="flex flex-wrap items-center gap-2">
                <span className="text-[13.5px] font-semibold break-all">{t.name}</span>
                <span className="text-[11px] text-muted">{t.language}</span>
                {t.category === "MARKETING" ? <Badge tone="warning">Promoción</Badge> : null}
              </span>
              <span className="mt-1 line-clamp-2 text-[13px] break-words text-muted">{t.structure.body}</span>
            </button>
          </li>
        ))}
      </ul>
    );

  const { structure } = selected;
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!isComplete(structure, values) || send.isPending) return;
        send.mutate(
          { type: "TEMPLATE", templateId: selected.id, values, name: selected.name, body: templateText(structure, values), buttons: structure.buttons, clientId: crypto.randomUUID() },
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

      <div aria-label="Vista previa" role="group" className="space-y-2 rounded-xl bg-surface-2 p-3 text-[13.5px] break-words whitespace-pre-wrap">
        {structure.header ? <p className="font-semibold">{fillText("header", structure.header, values)}</p> : null}
        <p>{fillText("body", structure.body, values)}</p>
        {structure.footer ? <p className="text-[12px] text-muted">{structure.footer}</p> : null}
        {structure.buttons.length ? (
          <div className="flex flex-wrap gap-1.5">
            {structure.buttons.map((b, i) => (
              <span key={i} className="rounded-lg border border-border bg-surface px-2.5 py-1 text-[12px] text-brand">
                {b}
              </span>
            ))}
          </div>
        ) : null}
      </div>

      {structure.slots.map((slot) => (
        <Field key={slot.key} label={slotLabel(slot)}>
          <Input aria-label={slotLabel(slot)} value={values[slot.key] ?? ""} maxLength={1024} onChange={(e) => setValues((v) => ({ ...v, [slot.key]: e.target.value }))} />
        </Field>
      ))}

      <div className="flex justify-end">
        <Button type="submit" variant="primary" loading={send.isPending} disabled={!isComplete(structure, values)}>
          <SendHorizontal /> Enviar plantilla
        </Button>
      </div>
    </form>
  );
}

"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Search, SendHorizontal, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog } from "@/components/ui/overlays";
import { Aviso, Badge, Field, Input, Segmented, Skeleton } from "@/components/ui/primitives";
import { EmptyState } from "@/components/brand/brand";
import { useActiveAccount } from "@/features/auth/store/session.store";
import { useConversationTemplates, useSendMessage } from "../hooks/use-inbox";
import { ARCHIVOS, revisarArchivo } from "../lib/plantilla-borrador";
import { CATEGORY_LABEL, enLista, faltantes, filtrarPlantillas, initialValues, nombreIdioma, nombreLegible, slotLabel, templateText, type TemplateValues } from "../lib/plantillas";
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
    <Dialog open={open} onOpenChange={onOpenChange} title="Plantillas" description="Mensajes aprobados por Meta para este número." className="md:max-w-2xl">
      {/* El contenido se desmonta al cerrar: cada apertura empieza de cero. */}
      <Contenido {...props} onSent={() => onOpenChange(false)} />
    </Dialog>
  );
}

type Tipo = "TODAS" | "UTILITY" | "MARKETING";

/** El foco se pone un instante después: la ventana, al abrirse, lo lleva primero a su botón de cerrar. */
function enfocarLuego(elemento: () => HTMLElement | null | undefined) {
  const espera = setTimeout(() => elemento()?.focus(), 0);
  return () => clearTimeout(espera);
}

function Contenido({ conversationId, firstName, onSent }: { conversationId: string; firstName: string; onSent: () => void }) {
  const { data: templates, isPending, error, refetch, isRefetching } = useConversationTemplates(conversationId, true);
  const [selected, setSelected] = useState<MessageTemplate | null>(null);
  const [busqueda, setBusqueda] = useState("");
  const [tipo, setTipo] = useState<Tipo>("TODAS");
  const rol = useActiveAccount()?.role;

  if (isPending)
    return (
      <div role="status" aria-label="Cargando plantillas" className="space-y-2">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-[74px] w-full rounded-xl" />
        ))}
      </div>
    );
  if (error)
    return (
      <Aviso action={<Button size="sm" variant="secondary" loading={isRefetching} onClick={() => refetch()}>Reintentar</Button>}>
        No se pudieron cargar las plantillas. {error.message}
      </Aviso>
    );
  if (!templates.length)
    return (
      <EmptyState
        compact
        title="No hay plantillas aprobadas para este número"
        description="Un propietario o administrador puede traerlas desde Meta en Ajustes → Canales, con el botón «Actualizar plantillas»."
        action={rol === "OWNER" || rol === "ADMIN" ? <Link href="/ajustes?tab=canales" className={buttonVariants({ variant: "secondary", size: "sm" })}>Ir a Ajustes → Canales</Link> : null}
      />
    );

  if (selected) return <Datos key={selected.id} conversationId={conversationId} template={selected} firstName={firstName} onVolver={() => setSelected(null)} onSent={onSent} />;
  return <Lista templates={templates} busqueda={busqueda} onBusqueda={setBusqueda} tipo={tipo} onTipo={setTipo} onElegir={setSelected} />;
}

/** Paso 1: encontrar la plantilla. Lo buscado se conserva al volver del paso 2. */
function Lista({ templates, busqueda, onBusqueda, tipo, onTipo, onElegir }: { templates: MessageTemplate[]; busqueda: string; onBusqueda: (v: string) => void; tipo: Tipo; onTipo: (v: Tipo) => void; onElegir: (t: MessageTemplate) => void }) {
  const buscador = useRef<HTMLInputElement>(null);
  useEffect(() => enfocarLuego(() => buscador.current), []);
  const hayDeAmbas = templates.some((t) => t.category === "MARKETING") && templates.some((t) => t.category !== "MARKETING");
  const visibles = filtrarPlantillas(templates, { texto: busqueda, categoria: hayDeAmbas && tipo !== "TODAS" ? tipo : undefined });
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-0 flex-1 basis-52">
          <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
          <Input ref={buscador} type="search" aria-label="Buscar plantilla" placeholder="Buscar por nombre o por texto" className="pl-9" value={busqueda} onChange={(e) => onBusqueda(e.target.value)} />
        </div>
        {hayDeAmbas ? (
          <Segmented
            label="Tipo de plantilla"
            value={tipo}
            onChange={onTipo}
            options={[
              { value: "TODAS", label: "Todas" },
              { value: "UTILITY", label: CATEGORY_LABEL.UTILITY },
              { value: "MARKETING", label: CATEGORY_LABEL.MARKETING },
            ]}
          />
        ) : null}
      </div>
      {visibles.length ? (
        <ul className="space-y-2">
          {visibles.map((t) => (
            <li key={t.id}>
              <button type="button" onClick={() => onElegir(t)} className="w-full rounded-xl border border-border p-3 text-left transition hover:border-brand/40 hover:bg-surface-2/60">
                <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="text-[13.5px] font-semibold break-words">{nombreLegible(t.name)}</span>
                  <Badge tone={t.category === "MARKETING" ? "warning" : "neutral"}>{CATEGORY_LABEL[t.category]}</Badge>
                  {t.structure.headerMedia ? <Badge tone="neutral">Con {ARCHIVOS[t.structure.headerMedia].nombre.toLowerCase()}{t.structure.needsMedia ? " · se elige al enviar" : ""}</Badge> : null}
                </span>
                <span className="mt-0.5 block text-[11px] break-all text-muted">
                  {t.name} · {nombreIdioma(t.language)}
                </span>
                <span className="mt-1 line-clamp-2 text-[13px] break-words text-foreground/80">{t.structure.body}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <div className="rounded-xl bg-surface-2 px-4 py-6 text-center text-[13px] text-muted">
          <p className="break-words">{busqueda.trim() ? `Ninguna plantilla coincide con «${busqueda.trim()}».` : "No hay plantillas de este tipo."}</p>
          {busqueda ? (
            <Button
              size="sm"
              variant="ghost"
              className="mt-2"
              onClick={() => {
                onBusqueda("");
                buscador.current?.focus();
              }}
            >
              Limpiar búsqueda
            </Button>
          ) : null}
        </div>
      )}
    </div>
  );
}

/** Paso 2: llenar los datos viendo cómo queda, y enviar. */
function Datos({ conversationId, template, firstName, onVolver, onSent }: { conversationId: string; template: MessageTemplate; firstName: string; onVolver: () => void; onSent: () => void }) {
  const send = useSendMessage(conversationId);
  const [values, setValues] = useState<TemplateValues>(() => initialValues(template.structure, firstName));
  const [archivo, setArchivo] = useState<File | null>(null);
  const formulario = useRef<HTMLFormElement>(null);
  const idFalta = useId();
  // El foco va al primer dato vacío; si no hay datos, al archivo por elegir o al botón de enviar.
  useEffect(
    () =>
      enfocarLuego(() => {
        const campos = [...(formulario.current?.querySelectorAll<HTMLInputElement>("input[data-dato]") ?? [])];
        return campos.find((c) => !c.value) ?? campos[0] ?? formulario.current?.querySelector<HTMLElement>("button[type=submit]:not(:disabled), input[type=file]");
      }),
    [],
  );

  const { structure } = template;
  const tipoArchivo = structure.headerMedia;
  const errorDeArchivo = archivo && tipoArchivo ? revisarArchivo(tipoArchivo, archivo) : null;
  const falta = [...faltantes(structure, values), ...(tipoArchivo && structure.needsMedia && !archivo ? [`${tipoArchivo === "IMAGE" ? "la" : "el"} ${ARCHIVOS[tipoArchivo].nombre.toLowerCase()}`] : [])];
  const listo = !falta.length && !errorDeArchivo;
  return (
    <form
      ref={formulario}
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!listo || send.isPending) return;
        send.mutate(
          { type: "TEMPLATE", templateId: template.id, values, name: template.name, body: templateText(structure, values), buttons: structure.buttons, clientId: crypto.randomUUID(), archivo: tipoArchivo ? archivo : null },
          {
            onSuccess: () => {
              toast.success("Plantilla enviada");
              onSent();
            },
          },
        );
      }}
    >
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" size="sm" variant="ghost" onClick={onVolver} disabled={send.isPending}>
          <ArrowLeft /> Otra plantilla
        </Button>
        <span className="text-[13px] font-semibold break-words">{nombreLegible(template.name)}</span>
        {template.category === "MARKETING" ? <Badge tone="warning">{CATEGORY_LABEL.MARKETING}</Badge> : null}
      </div>

      {/* En el celular primero se llenan los datos; en pantallas anchas, datos y vista previa van lado a lado. */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 md:items-start">
        <div className="space-y-4">
          {tipoArchivo ? (
            <div>
              <label className="flex cursor-pointer flex-wrap items-center gap-2 rounded-xl border border-dashed border-border px-3 py-2.5 text-[13px] focus-within:ring-2 focus-within:ring-ring hover:bg-surface-2/60">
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
                {archivo ? `Elegido: ${archivo.name}` : structure.needsMedia ? "Esta plantilla no tiene archivo fijo: elige el que va en este envío." : `Se envía el archivo fijo: ${template.media?.fileName ?? ""}`}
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
              <Input data-dato aria-label={slotLabel(slot)} value={values[slot.key] ?? ""} maxLength={1024} onChange={(e) => setValues((v) => ({ ...v, [slot.key]: e.target.value }))} />
            </Field>
          ))}
          {!structure.slots.length && !tipoArchivo ? <p className="text-[13px] text-muted">Esta plantilla no pide datos: revisa cómo queda y envíala.</p> : null}
        </div>
        <VistaPlantilla template={template} values={values} archivo={archivo} />
      </div>

      {send.error ? <Aviso>No se envió. {send.error.message}</Aviso> : null}

      {/* Pie fijo: el botón queda a la vista aunque el mensaje sea largo. */}
      <div className="sticky bottom-0 -mx-6 -mb-4 flex flex-wrap items-center justify-end gap-x-3 gap-y-1 border-t border-border bg-surface px-6 py-3">
        {falta.length ? (
          <p id={idFalta} className="min-w-0 text-[12.5px] break-words text-muted">
            Falta: {enLista(falta)}
          </p>
        ) : null}
        <Button type="submit" variant="primary" loading={send.isPending} disabled={!listo} aria-describedby={falta.length ? idFalta : undefined}>
          <SendHorizontal /> Enviar plantilla
        </Button>
      </div>
    </form>
  );
}

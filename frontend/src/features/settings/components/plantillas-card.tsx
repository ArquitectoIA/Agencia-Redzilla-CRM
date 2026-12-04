"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Pencil, Plus, RefreshCw, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/overlays";
import { Badge, Card, CardHeader, Skeleton } from "@/components/ui/primitives";
import { useSyncTemplates, useTemplateManagement, useTemplateMutations, useTemplates } from "@/features/inbox/hooks/use-inbox";
import { inboxService } from "@/features/inbox/api/inbox.service";
import { CATEGORY_LABEL } from "@/features/inbox/lib/plantillas";
import { ARCHIVOS, MOTIVO_RECHAZO, revisarArchivo } from "@/features/inbox/lib/plantilla-borrador";
import type { MessageTemplate, TemplateSyncResult } from "@/features/inbox/types";
import { PlantillaForm } from "./plantilla-form";

const STATUS: Record<MessageTemplate["status"], { label: string; tone: "success" | "warning" | "danger" | "neutral" }> = {
  APPROVED: { label: "Aprobada", tone: "success" },
  PENDING: { label: "En revisión", tone: "warning" },
  REJECTED: { label: "Rechazada", tone: "danger" },
  PAUSED: { label: "Pausada", tone: "warning" },
  DISABLED: { label: "Desactivada", tone: "danger" },
  OTHER: { label: "No disponible", tone: "neutral" },
};

const EDITABLES = new Set<MessageTemplate["status"]>(["APPROVED", "REJECTED", "PAUSED"]);

function ResultadoActualizacion({ result }: { result: TemplateSyncResult }) {
  if (!result.accounts.length) return <p role="status" className="px-5 pt-3 text-[13px] text-muted">No hay números de WhatsApp reales conectados: no hay nada que traer de Meta.</p>;
  return (
    <ul role="status" className="space-y-1 px-5 pt-3 text-[13px]">
      {result.accounts.map((a, i) => (
        <li key={i} className={a.ok ? "text-success" : "text-danger"}>
          <span className="font-medium">{a.channels.join(", ")}:</span> {a.ok ? `${a.count} ${a.count === 1 ? "plantilla" : "plantillas"} al día.` : a.error}
        </li>
      ))}
    </ul>
  );
}

/** Por qué una plantilla no se puede editar desde aquí (`null`: sí se puede). */
function motivoSinEditar(t: MessageTemplate): string | null {
  if (!t.wabaId) return null;
  if (!t.metaId) return "Pulsa «Actualizar plantillas» para poder editarla o borrarla.";
  if (t.status === "PENDING") return "Meta la está revisando: se puede editar cuando responda.";
  if (!EDITABLES.has(t.status)) return "En este estado Meta no deja editarla.";
  if ((t.parameterFormat && t.parameterFormat !== "POSITIONAL") || (t.structure.unsupported && !t.structure.needsMedia)) return "Tiene partes que Redzy aún no maneja: se edita en Meta.";
  return null;
}

/** Confirmar el borrado: no se puede deshacer, y dice cuántos envíos automáticos dejarían de salir. */
function BorrarPlantilla({ template, onClose }: { template: MessageTemplate; onClose: () => void }) {
  const { borrar } = useTemplateMutations();
  const [fallo, setFallo] = useState<string | null>(null);
  // Si no se puede consultar el uso, se deja borrar igual: el aviso es una ayuda, no un candado.
  const consulta = useQuery({ queryKey: ["inbox", "templates", "usage", template.id], queryFn: () => inboxService.templateUsage(template.id), retry: false, gcTime: 0 });
  const uso = consulta.data ?? (consulta.isError ? { automations: 0, reminders: 0 } : null);
  const enUso = uso && uso.automations + uso.reminders > 0;
  return (
    <Dialog
      open
      onOpenChange={(v) => (v ? undefined : onClose())}
      title="Borrar plantilla"
      description={<span className="break-all">{template.name} · {template.language}</span>}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            variant="danger"
            loading={borrar.isPending}
            disabled={!uso}
            onClick={() => borrar.mutate(template.id, { onSuccess: () => (toast.success("Plantilla borrada"), onClose()), onError: (e) => setFallo(e.message) })}
          >
            <Trash2 /> Borrar en Meta
          </Button>
        </>
      }
    >
      <div className="space-y-2 text-sm">
        <p>Se borra de Meta y de Redzy. <span className="font-medium">No se puede deshacer.</span></p>
        {template.status === "APPROVED" ? <p className="text-muted">Meta no deja volver a usar este nombre durante 30 días.</p> : null}
        <p className="text-muted">Los mensajes que ya se enviaron con ella conservan su texto.</p>
        {enUso ? (
          <p role="alert" className="rounded-xl bg-warning/10 px-3 py-2 text-warning">
            La usan {uso.automations} {uso.automations === 1 ? "automatización" : "automatizaciones"} y {uso.reminders} {uso.reminders === 1 ? "recordatorio pendiente" : "recordatorios pendientes"}: esos envíos dejarán de salir.
          </p>
        ) : null}
        {fallo ? <p role="alert" className="rounded-xl bg-danger/10 px-3 py-2 break-words text-danger">{fallo}</p> : null}
      </div>
    </Dialog>
  );
}

/** Subir la copia del archivo de una plantilla que lo lleva en el encabezado. */
function SubirArchivo({ template }: { template: MessageTemplate }) {
  const { subirArchivo } = useTemplateMutations();
  const tipo = template.structure.headerMedia!;
  return (
    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border px-2.5 py-1.5 text-[13px] font-medium hover:bg-surface-2">
      <Upload className="size-4" />
      {subirArchivo.isPending ? "Subiendo…" : template.media ? "Cambiar archivo" : "Subir archivo"}
      <input
        type="file"
        className="sr-only"
        aria-label={`Subir archivo de ${template.name}`}
        accept={ARCHIVOS[tipo].tipos.join(",")}
        disabled={subirArchivo.isPending}
        onChange={(e) => {
          const archivo = e.target.files?.[0];
          e.target.value = "";
          if (!archivo) return;
          const error = revisarArchivo(tipo, archivo);
          if (error) return void toast.error(error);
          subirArchivo.mutate({ id: template.id, archivo }, { onSuccess: () => toast.success("Archivo guardado: la plantilla ya se puede enviar") });
        }}
      />
    </label>
  );
}

/** Plantillas de WhatsApp de la empresa. Las gestiona quien tiene el permiso (propietario y administrador, siempre). */
export function PlantillasCard() {
  const { data: templates, isPending, error } = useTemplates();
  const { data: gestion } = useTemplateManagement();
  const sync = useSyncTemplates();
  const puede = gestion?.canManage ?? false;
  const [formulario, setFormulario] = useState<{ template: MessageTemplate | null } | null>(null);
  const [borrando, setBorrando] = useState<MessageTemplate | null>(null);
  return (
    <Card className="lg:col-span-2">
      <CardHeader
        className="flex-wrap"
        title="Plantillas de WhatsApp"
        description="Los mensajes aprobados por Meta para escribir cuando pasaron más de 24 horas"
        action={
          puede ? (
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" size="sm" loading={sync.isPending} onClick={() => sync.mutate()}>
                {!sync.isPending ? <RefreshCw /> : null} Actualizar plantillas
              </Button>
              <Button variant="primary" size="sm" onClick={() => setFormulario({ template: null })}>
                <Plus /> Nueva plantilla
              </Button>
            </div>
          ) : null
        }
      />
      {sync.data ? <ResultadoActualizacion result={sync.data} /> : null}
      {isPending ? (
        <div className="p-5">
          <Skeleton className="h-16 w-full" />
        </div>
      ) : error ? (
        <p role="alert" className="p-5 text-sm text-danger">{error.message}</p>
      ) : !templates.length ? (
        <p className="p-5 text-sm text-muted">Todavía no hay plantillas. {puede ? "Crea una con «Nueva plantilla» o pulsa «Actualizar plantillas» para traer las de Meta." : "Las crea quien tenga el permiso; un propietario o administrador lo da en Equipo."}</p>
      ) : (
        <ul className="divide-y divide-border px-5 py-2">
          {templates.map((t) => {
            const sinEditar = motivoSinEditar(t);
            const faltaArchivo = t.structure.needsMedia;
            return (
              <li key={t.id} className="py-3" aria-label={`Plantilla ${t.name}`}>
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-medium break-all">{t.name}</p>
                  <span className="text-[12px] text-muted">{t.language}</span>
                  <Badge tone={STATUS[t.status].tone}>{STATUS[t.status].label}</Badge>
                  <Badge tone={t.category === "MARKETING" ? "warning" : "neutral"}>{CATEGORY_LABEL[t.category]}</Badge>
                  {t.structure.headerMedia ? <Badge tone="neutral">Con {ARCHIVOS[t.structure.headerMedia].nombre.toLowerCase()}</Badge> : null}
                  {faltaArchivo ? <Badge tone="warning">Falta el archivo</Badge> : t.structure.unsupported ? <Badge tone="info">Aún no disponible</Badge> : null}
                </div>
                <p className="mt-1 text-[13px] break-words whitespace-pre-wrap text-muted">{t.structure.body || "(sin texto)"}</p>
                {t.status === "REJECTED" && t.rejectedReason ? <p className="mt-1 text-[12px] text-danger">Motivo: {MOTIVO_RECHAZO[t.rejectedReason] ?? t.rejectedReason}</p> : null}
                {faltaArchivo ? (
                  <p className="mt-1 text-[12px] text-warning">Lleva {ARCHIVOS[t.structure.headerMedia!].nombre.toLowerCase()} en el encabezado: sube el archivo para poder enviarla.</p>
                ) : t.structure.unsupported ? (
                  <p className="mt-1 text-[12px] text-info">{t.structure.unsupported}</p>
                ) : null}
                {t.media ? <p className="mt-1 text-[12px] break-all text-muted">Archivo: {t.media.fileName}</p> : null}
                <p className="mt-1 text-[12px] text-muted">{t.wabaId ? (t.channels?.length ? t.channels.join(", ") : "Sin número conectado") : "De ejemplo (números simulados)"}</p>
                {puede && t.wabaId ? (
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    {t.structure.headerMedia ? <SubirArchivo template={t} /> : null}
                    {sinEditar ? null : (
                      <Button size="sm" variant="secondary" aria-label={`Editar ${t.name}`} onClick={() => setFormulario({ template: t })}>
                        <Pencil /> Editar
                      </Button>
                    )}
                    {t.metaId ? (
                      <Button size="sm" variant="ghost" aria-label={`Borrar ${t.name}`} onClick={() => setBorrando(t)}>
                        <Trash2 /> Borrar
                      </Button>
                    ) : null}
                    {sinEditar ? <span className="text-[12px] text-muted">{sinEditar}</span> : null}
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
      <PlantillaForm open={formulario !== null} onOpenChange={(v) => (v ? undefined : setFormulario(null))} template={formulario?.template} accounts={gestion?.accounts ?? []} />
      {borrando ? <BorrarPlantilla template={borrando} onClose={() => setBorrando(null)} /> : null}
    </Card>
  );
}

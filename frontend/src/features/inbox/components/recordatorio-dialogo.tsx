"use client";

import { useState } from "react";
import { AlarmClock, AlertTriangle, Workflow, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/overlays";
import { Input, Label, Select, Skeleton } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";
import { useAccionesRecordatorio, useConversationTemplates, useFlujosActivos, useRecordatorios } from "../hooks/use-inbox";
import type { ChannelType } from "../types";
import { ChannelIcon } from "./channel-icon";

type Tipo = "FLOW" | "TEMPLATE";

const dosDigitos = (n: number) => String(n).padStart(2, "0");
const aTexto = (d: Date) => `${d.getFullYear()}-${dosDigitos(d.getMonth() + 1)}-${dosDigitos(d.getDate())}`;

/** Mañana a las 9:00 en la hora de quien programa. */
function porDefecto() {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return { fecha: aTexto(d), hora: "09:00" };
}

const cuando = (iso: string) => new Intl.DateTimeFormat("es", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }).format(new Date(iso));

interface Props {
  conversationId: string;
  channelType: ChannelType;
  nombre: string | null;
  open: boolean;
  onOpenChange: (abierto: boolean) => void;
}

/**
 * Programar un recordatorio en un chat: se elige el día y la hora y, a esa hora, se envía solo un flujo de
 * Automatizaciones o una plantilla de mensaje (WhatsApp). Las listas se leen cada vez que se abre la ventana.
 */
export function RecordatorioDialogo({ open, onOpenChange, ...props }: Props) {
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={
        <span className="flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-xl bg-brand-soft text-brand">
            <AlarmClock className="size-5" />
          </span>
          Programar recordatorio
        </span>
      }
      description={props.nombre ? `En el chat con ${props.nombre}. A la hora elegida se envía solo.` : "A la hora elegida se envía solo."}
    >
      {/* El contenido se desmonta al cerrar: cada apertura empieza de cero y vuelve a leer las listas. */}
      <Contenido {...props} onListo={() => onOpenChange(false)} />
    </Dialog>
  );
}

function Contenido({ conversationId, channelType, onListo }: Omit<Props, "open" | "onOpenChange" | "nombre"> & { onListo: () => void }) {
  const inicial = porDefecto();
  const [fecha, setFecha] = useState(inicial.fecha);
  const [hora, setHora] = useState(inicial.hora);
  const [tipo, setTipo] = useState<Tipo>("TEMPLATE");
  const [elegido, setElegido] = useState("");
  const flujos = useFlujosActivos(tipo === "FLOW");
  const plantillas = useConversationTemplates(conversationId, tipo === "TEMPLATE");
  const programados = useRecordatorios(conversationId, true);
  const { programar, cancelar } = useAccionesRecordatorio(conversationId);

  const fechaHora = fecha && hora ? new Date(`${fecha}T${hora}`) : null;
  const futura = !!fechaHora && !Number.isNaN(fechaHora.getTime()) && fechaHora > new Date();
  // No se pueden enviar solas las plantillas con varios datos por completar ni las que piden elegir un archivo.
  const opcionesPlantilla = (plantillas.data ?? []).filter((t) => t.structure.slots.length <= 1 && !t.structure.needsMedia);
  const puede = futura && !!elegido;

  const enviar = () => {
    if (!puede || !fechaHora) return;
    const base = { runAt: fechaHora.toISOString() };
    programar.mutate(tipo === "FLOW" ? { ...base, kind: "FLOW", automationId: elegido } : { ...base, kind: "TEMPLATE", templateId: elegido }, { onSuccess: onListo });
  };

  const cambiarTipo = (nuevo: Tipo) => {
    setTipo(nuevo);
    setElegido("");
  };

  return (
    <div className="space-y-5">
      <div className="space-y-3 rounded-xl border border-border bg-surface-2/60 p-4">
        <p className="text-xs font-semibold tracking-wide text-muted uppercase">¿Cuándo?</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <Label htmlFor="rc-fecha">Día</Label>
            <Input id="rc-fecha" type="date" value={fecha} min={aTexto(new Date())} onChange={(e) => setFecha(e.target.value)} />
          </div>
          <div>
            <Label htmlFor="rc-hora">Hora</Label>
            <Input id="rc-hora" type="time" value={hora} onChange={(e) => setHora(e.target.value)} />
          </div>
        </div>
        {futura ? null : <p role="alert" className="text-xs text-danger">Elige un día y una hora que todavía no hayan pasado.</p>}
      </div>

      <div className="space-y-3">
        <p className="text-xs font-semibold tracking-wide text-muted uppercase">¿Qué se envía?</p>
        <div role="radiogroup" aria-label="Qué se envía" className="grid gap-2 sm:grid-cols-2">
          {(
            [
              { valor: "FLOW", nombre: "Enviar flujo", icono: <Workflow className="size-5" /> },
              { valor: "TEMPLATE", nombre: "Enviar plantilla de mensaje", icono: <ChannelIcon type="WHATSAPP" className="size-5" /> },
            ] as const
          ).map((o) => (
            <button
              key={o.valor}
              type="button"
              role="radio"
              aria-checked={tipo === o.valor}
              onClick={() => cambiarTipo(o.valor)}
              className={cn(
                "flex items-center gap-2.5 rounded-xl border p-3 text-left text-[13.5px] font-semibold transition",
                tipo === o.valor ? "border-brand bg-brand-soft" : "border-border hover:border-brand/40 hover:bg-surface-2/60",
              )}
            >
              <span className="grid size-8 shrink-0 place-items-center text-muted">{o.icono}</span>
              {o.nombre}
            </button>
          ))}
        </div>

        {tipo === "FLOW" ? (
          flujos.isPending ? (
            <Skeleton className="h-10 w-full" />
          ) : flujos.error ? (
            <p role="alert" className="text-sm text-danger">{flujos.error.message}</p>
          ) : flujos.data.length === 0 ? (
            <p className="text-sm text-muted">No hay flujos activos. Un gerente puede crearlos y activarlos en Automatizaciones.</p>
          ) : (
            <Select aria-label="Flujo" value={elegido} onChange={(e) => setElegido(e.target.value)}>
              <option value="">Elige un flujo…</option>
              {flujos.data.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </Select>
          )
        ) : plantillas.isPending ? (
          <Skeleton className="h-10 w-full" />
        ) : plantillas.error ? (
          <p role="alert" className="text-sm text-danger">{plantillas.error.message}</p>
        ) : channelType !== "WHATSAPP" || opcionesPlantilla.length === 0 ? (
          <p className="text-sm text-muted">
            {channelType !== "WHATSAPP"
              ? "Las plantillas de mensaje son de WhatsApp: este chat es de otro canal."
              : "No hay plantillas aprobadas que se puedan enviar solas en este número. Un propietario o administrador puede traerlas en Ajustes → Canales."}
          </p>
        ) : (
          <Select aria-label="Plantilla" value={elegido} onChange={(e) => setElegido(e.target.value)}>
            <option value="">Elige una plantilla…</option>
            {opcionesPlantilla.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name} ({t.language})
              </option>
            ))}
          </Select>
        )}
      </div>

      {programados.data?.length ? (
        <div className="space-y-2">
          <p className="text-xs font-semibold tracking-wide text-muted uppercase">Ya programados en este chat</p>
          <ul className="space-y-1.5">
            {programados.data.map((r) => (
              <li key={r.id} className={cn("flex items-start gap-2 rounded-lg border px-3 py-2 text-[13px]", r.status === "FAILED" ? "border-danger/40 bg-danger/5" : "border-border")}>
                {r.status === "FAILED" ? <AlertTriangle className="mt-0.5 size-4 shrink-0 text-danger" /> : <AlarmClock className="mt-0.5 size-4 shrink-0 text-muted" />}
                <span className="min-w-0 flex-1">
                  <span className="block font-medium break-words">{r.label}</span>
                  <span className="block text-muted">{r.status === "FAILED" ? `No se pudo enviar (${cuando(r.runAt)}): ${r.error ?? "sin detalle"}` : cuando(r.runAt)}</span>
                </span>
                <button
                  type="button"
                  aria-label={r.status === "FAILED" ? `Descartar el aviso de ${r.label}` : `Cancelar el recordatorio ${r.label}`}
                  title={r.status === "FAILED" ? "Descartar aviso" : "Cancelar recordatorio"}
                  onClick={() => cancelar.mutate(r.id)}
                  className="grid size-6 shrink-0 place-items-center rounded-md text-muted hover:bg-surface-2 hover:text-foreground"
                >
                  <X className="size-4" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="flex justify-end gap-2 pt-1">
        <Button variant="ghost" onClick={onListo}>
          Cancelar
        </Button>
        <Button variant="primary" disabled={!puede} loading={programar.isPending} onClick={enviar}>
          Programar
        </Button>
      </div>
    </div>
  );
}

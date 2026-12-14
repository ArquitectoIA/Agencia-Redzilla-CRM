"use client";

import { useState, type ReactNode } from "react";
import { addDays, addHours, format, setHours, setMinutes, startOfDay } from "date-fns";
import { es } from "date-fns/locale";
import { AlarmClock, AlertTriangle, CalendarClock, ChevronDown, FileText, Timer, Type, Workflow, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/overlays";
import { Input, Label, Select, Skeleton, Textarea } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";
import { useAccionesRecordatorio, useAccionesSiguienteMensaje, useConversationTemplates, useFlujosActivos, useRecordatorios } from "../hooks/use-inbox";
import type { ChannelType, ConversationDetail } from "../types";
import { aunNoTeEscribio, useVentanaCerrada } from "./window-countdown";

type Tipo = "TEXT" | "TEMPLATE" | "FLOW";

/** El texto libre tiene que salir 2 minutos antes de que cierre la ventana de 24 h (la misma regla del servidor). */
const MARGEN_DE_VENTANA_MS = 2 * 60 * 1000;
const MAX_TEXTO = 4096;
const FORMATO_LOCAL = "yyyy-MM-dd'T'HH:mm";

/** El reloj, aparte del dibujo de la pantalla (solo se lee al tocar algo). */
const reloj = () => Date.now();

const cuando = (d: Date | string) => format(new Date(d), "EEE d MMM, HH:mm", { locale: es });

/** Última hora en la que se puede programar un texto libre; sin ventana de 24 h (otros canales) no hay tope. */
function topeDe(w: ConversationDetail["window"]): Date | null {
  return w.applies && w.expiresAt ? new Date(new Date(w.expiresAt).getTime() - MARGEN_DE_VENTANA_MS) : null;
}

/** La hora que se propone: en 2 horas (sin pasarse del tope) con la ventana de 24 h; sin ventana, mañana a las 9:00. */
function horaPropuesta(tope: Date | null): Date {
  if (!tope) return setMinutes(setHours(addDays(startOfDay(new Date()), 1), 9), 0);
  const propuesta = new Date(Date.now() + 2 * 3_600_000);
  propuesta.setMinutes(Math.floor(propuesta.getMinutes() / 5) * 5, 0, 0);
  return propuesta.getTime() > tope.getTime() ? new Date(Math.floor(tope.getTime() / 60_000) * 60_000) : propuesta;
}

/** Los atajos de hora: lo que más se pide, sin tener que escribir el día. */
function atajosDeHora(): { nombre: string; fecha: Date }[] {
  const ahora = new Date();
  const a9 = (d: Date) => setMinutes(setHours(d, 9), 0);
  return [
    { nombre: "En 1 hora", fecha: new Date(Math.ceil(addHours(ahora, 1).getTime() / 300_000) * 300_000) },
    { nombre: "Mañana 9:00", fecha: a9(addDays(startOfDay(ahora), 1)) },
    { nombre: "En 3 días", fecha: a9(addDays(startOfDay(ahora), 3)) },
    { nombre: "En 1 semana", fecha: a9(addDays(startOfDay(ahora), 7)) },
  ];
}

/** Un selector que se nota que es un selector: borde de color y una flecha hacia abajo a la derecha. */
function SelectorVisible({ className, children, ...props }: React.ComponentProps<typeof Select>) {
  return (
    <div className="relative">
      <Select className={cn("border-brand/50 bg-none! pr-11 font-medium hover:border-brand", className)} {...props}>
        {children}
      </Select>
      <span aria-hidden className="pointer-events-none absolute inset-y-1 right-1 grid w-8 place-items-center rounded-md bg-brand-soft text-brand">
        <ChevronDown className="size-5" strokeWidth={3} />
      </span>
    </div>
  );
}

interface Props {
  conversationId: string;
  channelType: ChannelType;
  nombre: string | null;
  window: ConversationDetail["window"];
  open: boolean;
  onOpenChange: (abierto: boolean) => void;
  /** Para cambiar un texto ya programado: arranca con su mensaje y su hora. */
  inicial?: { texto: string; hora: Date } | null;
}

const TIPOS: { valor: Tipo; nombre: string; ayuda: string; icono: ReactNode; color: string }[] = [
  { valor: "TEXT", nombre: "Texto", ayuda: "Lo escribes tú", icono: <Type className="size-5" />, color: "bg-brand-soft text-brand" },
  { valor: "TEMPLATE", nombre: "Plantilla", ayuda: "Aprobada por Meta", icono: <FileText className="size-5" />, color: "bg-success/15 text-success" },
  { valor: "FLOW", nombre: "Flujo", ayuda: "Automatización", icono: <Workflow className="size-5" />, color: "bg-info/15 text-info" },
];
const NOMBRE_DE_TIPO: Record<Tipo, string> = { TEXT: "Texto", TEMPLATE: "Plantilla", FLOW: "Flujo" };

/**
 * Programar algo en un chat: se elige qué se envía (un texto, una plantilla de WhatsApp o un flujo de Automatizaciones) y
 * cuándo, y a esa hora sale solo. Reúne lo que antes eran dos pantallas («siguiente mensaje» y «recordatorio»).
 * El contenido se monta al abrir: cada apertura empieza de cero y vuelve a leer las listas.
 */
export function ProgramarDialogo({ open, onOpenChange, ...props }: Props) {
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={
        <span className="flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-xl bg-brand-soft text-brand">
            <CalendarClock className="size-5" />
          </span>
          Programar
        </span>
      }
      description={props.nombre ? `En el chat con ${props.nombre}. A la hora elegida se envía solo.` : "A la hora elegida se envía solo."}
    >
      <Contenido {...props} onListo={() => onOpenChange(false)} />
    </Dialog>
  );
}

function Contenido({ conversationId, channelType, window: ventana, inicial, onListo }: Omit<Props, "open" | "onOpenChange" | "nombre"> & { onListo: () => void }) {
  const cerrada = useVentanaCerrada(ventana);
  const tope = topeDe(ventana);
  // El texto libre solo se puede programar con la ventana abierta y con tiempo antes del cierre.
  const [ahoraInicial] = useState(reloj);
  const textoDisponible = !cerrada && !(tope && tope.getTime() <= ahoraInicial);

  const [tipo, setTipo] = useState<Tipo>(inicial || textoDisponible ? "TEXT" : channelType === "WHATSAPP" ? "TEMPLATE" : "FLOW");
  const [texto, setTexto] = useState(inicial?.texto ?? "");
  const [hora, setHora] = useState(() => format(inicial?.hora ?? horaPropuesta(textoDisponible ? tope : null), FORMATO_LOCAL));
  const [elegido, setElegido] = useState("");
  const [ahora, setAhora] = useState(ahoraInicial);

  const flujos = useFlujosActivos(tipo === "FLOW");
  const plantillas = useConversationTemplates(conversationId, tipo === "TEMPLATE");
  const programados = useRecordatorios(conversationId, true);
  const accionesRecordatorio = useAccionesRecordatorio(conversationId);
  const accionesTexto = useAccionesSiguienteMensaje(conversationId);

  const fecha = hora ? new Date(hora) : null;
  const fechaValida = !!fecha && !Number.isNaN(fecha.getTime());
  const errorDeHora = !fechaValida
    ? "Elige el día y la hora"
    : fecha.getTime() <= ahora
      ? "Elige una hora que todavía no haya pasado"
      : tipo === "TEXT" && tope && fecha.getTime() > tope.getTime()
        ? `Elige una hora anterior al cierre de la ventana de 24 h (hasta ${cuando(tope)})`
        : null;

  // No se pueden enviar solas las plantillas con varios datos por completar ni las que piden elegir un archivo.
  const opcionesPlantilla = (plantillas.data ?? []).filter((t) => t.structure.slots.length <= 1 && !t.structure.needsMedia);
  const contenidoListo = tipo === "TEXT" ? texto.trim().length > 0 && texto.length <= MAX_TEXTO : !!elegido;
  const puede = !errorDeHora && contenidoListo;
  const guardando = accionesRecordatorio.programar.isPending || accionesTexto.programar.isPending;
  const yaHayTexto = (programados.data ?? []).some((r) => r.kind === "TEXT");

  const tocar = () => setAhora(reloj());

  const cambiarTipo = (nuevo: Tipo) => {
    setTipo(nuevo);
    setElegido("");
    tocar();
  };

  const enviar = () => {
    const t = reloj();
    setAhora(t);
    // Si mientras tanto la hora ya pasó, se actualiza «ahora» y el aviso aparece solo.
    if (!puede || !fecha || fecha.getTime() <= t) return;
    const runAt = fecha.toISOString();
    if (tipo === "TEXT") accionesTexto.programar.mutate({ body: texto.trim(), runAt }, { onSuccess: onListo });
    else accionesRecordatorio.programar.mutate(tipo === "FLOW" ? { runAt, kind: "FLOW", automationId: elegido } : { runAt, kind: "TEMPLATE", templateId: elegido }, { onSuccess: onListo });
  };

  const atajos = atajosDeHora();

  return (
    <div className="space-y-5">
      <section aria-label="Qué se envía" className="space-y-2.5">
        <p className="text-xs font-semibold tracking-wide text-muted uppercase">¿Qué se envía?</p>
        <div role="radiogroup" aria-label="Qué se envía" className="grid grid-cols-3 gap-2">
          {TIPOS.map((t) => {
            const bloqueado = t.valor === "TEXT" && !textoDisponible && !inicial;
            return (
              <button
                key={t.valor}
                type="button"
                role="radio"
                aria-checked={tipo === t.valor}
                disabled={bloqueado}
                title={bloqueado ? "La ventana de 24 h cerró: ya no se puede programar un texto libre" : undefined}
                onClick={() => cambiarTipo(t.valor)}
                className={cn(
                  "flex flex-col items-center gap-1.5 rounded-xl border p-2.5 text-center transition disabled:cursor-not-allowed disabled:opacity-45",
                  tipo === t.valor ? "border-brand bg-brand-soft/60 ring-2 ring-brand/25" : "border-border hover:border-brand/40 hover:bg-surface-2/60",
                )}
              >
                <span aria-hidden className={cn("grid size-9 place-items-center rounded-full", t.color)}>
                  {t.icono}
                </span>
                <span className="text-[13.5px] leading-tight font-semibold">{t.nombre}</span>
                <span className="text-[11px] leading-tight text-muted">{t.ayuda}</span>
              </button>
            );
          })}
        </div>
        {!textoDisponible && !inicial ? (
          <p className="flex items-start gap-1.5 text-xs text-muted">
            <Timer className="mt-0.5 size-3.5 shrink-0" /> {aunNoTeEscribio(ventana) ? "Aún no te ha escrito: no se le puede programar un texto libre." : `La ventana de 24 h ${cerrada ? "cerró" : "está por cerrar"}: con texto libre ya no da tiempo.`} Elige una plantilla o un flujo.
          </p>
        ) : null}
      </section>

      <section aria-label="Contenido" className="space-y-2.5">
        {tipo === "TEXT" ? (
          <div className="space-y-1.5">
            <Textarea
              aria-label="Mensaje para el cliente"
              placeholder="Escribe el mensaje que se enviará al cliente…"
              value={texto}
              maxLength={MAX_TEXTO}
              rows={3}
              autoFocus
              onChange={(e) => {
                setTexto(e.target.value);
                tocar();
              }}
              className="min-h-20 resize-y"
            />
            <div className="flex items-start justify-between gap-3 text-xs text-muted">
              <span>Si el cliente escribe antes, este mensaje se cancela solo.</span>
              <span className="shrink-0 tabular-nums">
                {texto.length}/{MAX_TEXTO}
              </span>
            </div>
            {yaHayTexto && !inicial ? <p className="text-xs font-medium text-warning">Ya hay un mensaje de texto programado: este lo reemplaza (solo puede haber uno por chat).</p> : null}
            {tope ? (
              <p className="flex items-center gap-1.5 text-xs text-muted">
                <Timer className="size-3.5" /> La ventana de 24 h cierra a las {format(new Date(ventana.expiresAt!), "HH:mm")}: el mensaje tiene que salir antes.
              </p>
            ) : null}
          </div>
        ) : tipo === "FLOW" ? (
          flujos.isPending ? (
            <Skeleton className="h-10 w-full" />
          ) : flujos.error ? (
            <p role="alert" className="text-sm text-danger">
              {flujos.error.message}
            </p>
          ) : flujos.data.length === 0 ? (
            <p className="text-sm text-muted">No hay flujos activos. Un gerente puede crearlos y activarlos en Automatizaciones.</p>
          ) : (
            <SelectorVisible aria-label="Flujo" value={elegido} onChange={(e) => setElegido(e.target.value)}>
              <option value="">Elige un flujo…</option>
              {flujos.data.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </SelectorVisible>
          )
        ) : plantillas.isPending ? (
          <Skeleton className="h-10 w-full" />
        ) : plantillas.error ? (
          <p role="alert" className="text-sm text-danger">
            {plantillas.error.message}
          </p>
        ) : channelType !== "WHATSAPP" || opcionesPlantilla.length === 0 ? (
          <p className="text-sm text-muted">
            {channelType !== "WHATSAPP"
              ? "Las plantillas de mensaje son de WhatsApp: este chat es de otro canal."
              : "No hay plantillas aprobadas que se puedan enviar solas en este número. Un propietario o administrador puede traerlas en Ajustes → Canales."}
          </p>
        ) : (
          <SelectorVisible aria-label="Plantilla" value={elegido} onChange={(e) => setElegido(e.target.value)}>
            <option value="">Elige una plantilla…</option>
            {opcionesPlantilla.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name} ({t.language})
              </option>
            ))}
          </SelectorVisible>
        )}
      </section>

      <section aria-label="Cuándo" className="space-y-2.5 rounded-xl border border-border bg-surface-2/60 p-3.5">
        <p className="text-xs font-semibold tracking-wide text-muted uppercase">¿Cuándo?</p>
        <div className="flex flex-wrap gap-1.5">
          {atajos.map((a) => {
            const pasadoElTope = tipo === "TEXT" && !!tope && a.fecha.getTime() > tope.getTime();
            const activo = hora === format(a.fecha, FORMATO_LOCAL);
            return (
              <button
                key={a.nombre}
                type="button"
                disabled={pasadoElTope}
                aria-pressed={activo}
                onClick={() => {
                  setHora(format(a.fecha, FORMATO_LOCAL));
                  tocar();
                }}
                className={cn(
                  "rounded-full border px-3 py-1.5 text-[12.5px] font-medium transition disabled:cursor-not-allowed disabled:opacity-40",
                  activo ? "border-brand bg-brand text-white" : "border-border bg-surface hover:border-brand/50",
                )}
              >
                {a.nombre}
              </button>
            );
          })}
        </div>
        <div>
          <Label htmlFor="pg-hora">Día y hora</Label>
          <Input
            id="pg-hora"
            type="datetime-local"
            aria-label="Fecha y hora de envío"
            value={hora}
            min={format(ahora, FORMATO_LOCAL)}
            max={tipo === "TEXT" && tope ? format(tope, FORMATO_LOCAL) : undefined}
            onChange={(e) => {
              setHora(e.target.value);
              tocar();
            }}
          />
        </div>
        {errorDeHora ? (
          <p role="alert" className="text-xs font-medium text-danger">
            {errorDeHora}
          </p>
        ) : (
          <p className="text-xs text-muted">Se enviará el {cuando(fecha!)}.</p>
        )}
      </section>

      {programados.data?.length ? (
        <section aria-label="Ya programados" className="space-y-2">
          <p className="text-xs font-semibold tracking-wide text-muted uppercase">Ya programados en este chat</p>
          <ul className="space-y-1.5">
            {programados.data.map((r) => {
              const fallo = r.status === "FAILED";
              return (
                <li key={r.id} className={cn("flex items-start gap-2 rounded-lg border px-3 py-2 text-[13px]", fallo ? "border-danger/40 bg-danger/5" : "border-border")}>
                  {fallo ? <AlertTriangle className="mt-0.5 size-4 shrink-0 text-danger" /> : <AlarmClock className="mt-0.5 size-4 shrink-0 text-muted" />}
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium break-words">
                      <span className="mr-1.5 rounded bg-surface-2 px-1.5 py-0.5 text-[11px] font-semibold text-muted">{NOMBRE_DE_TIPO[r.kind]}</span>
                      {r.label}
                    </span>
                    <span className="block text-muted">{fallo ? `No se pudo enviar (${cuando(r.runAt)}): ${r.error ?? "sin detalle"}` : cuando(r.runAt)}</span>
                  </span>
                  <button
                    type="button"
                    aria-label={fallo ? `Descartar el aviso de ${r.label}` : `Cancelar lo programado: ${r.label}`}
                    title={fallo ? "Descartar aviso" : "Cancelar"}
                    onClick={() => (r.kind === "TEXT" ? accionesTexto.cancelar.mutate() : accionesRecordatorio.cancelar.mutate(r.id))}
                    className="grid size-7 shrink-0 place-items-center rounded-md text-muted hover:bg-surface-2 hover:text-foreground"
                  >
                    <X className="size-4" />
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      <div className="flex justify-end gap-2 pt-1">
        <Button variant="ghost" onClick={onListo}>
          Cancelar
        </Button>
        <Button variant="primary" disabled={!puede} loading={guardando} onClick={enviar}>
          Programar
        </Button>
      </div>
    </div>
  );
}

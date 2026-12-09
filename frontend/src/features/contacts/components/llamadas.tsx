"use client";

import { useState } from "react";
import { PhoneCall, PhoneIncoming, PhoneMissed, PhoneOutgoing, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/overlays";
import { Card, CardHeader, Field, Input, Textarea } from "@/components/ui/primitives";
import { useMemberMap } from "@/features/team";
import { fullDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useContactMutations } from "../hooks/use-contacts";
import { CALL_OUTCOME_LABEL, type CallDirection, type CallOutcome, type PersonCall } from "../types";

const RESULTADOS: CallOutcome[] = ["ANSWERED", "NO_ANSWER", "BUSY", "VOICEMAIL", "WRONG_NUMBER"];
const TONO: Record<CallOutcome, string> = {
  STARTED: "bg-surface-2 text-muted",
  ANSWERED: "bg-emerald-500/12 text-emerald-700",
  NO_ANSWER: "bg-amber-500/15 text-amber-700",
  BUSY: "bg-amber-500/15 text-amber-700",
  VOICEMAIL: "bg-sky-500/12 text-sky-700",
  WRONG_NUMBER: "bg-red-500/12 text-red-700",
};

const duracion = (s: number | null) => (s ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")} min` : "");

/** «Llamadas»: el registro interno de lo que se ha llamado a este cliente (y cómo le fue), para que todo el equipo lo sepa. */
export function LlamadasCard({ personId, llamadas, puedeEditar, onRegistrar }: { personId: string; llamadas: PersonCall[]; puedeEditar: boolean; onRegistrar: (llamada?: PersonCall) => void }) {
  const m = useContactMutations(personId);
  const miembros = useMemberMap();
  return (
    <Card>
      <CardHeader
        title="Llamadas"
        description="Registro interno de las llamadas con este cliente"
        action={
          puedeEditar ? (
            <Button variant="secondary" size="sm" onClick={() => onRegistrar()}>
              <PhoneCall /> Registrar
            </Button>
          ) : null
        }
      />
      <div className="space-y-2 p-3">
        {llamadas.length === 0 ? <p className="px-2 py-3 text-sm text-muted">Todavía no hay llamadas registradas.</p> : null}
        {llamadas.map((c) => {
          const sinAnotar = c.outcome === "STARTED";
          const Icono = sinAnotar ? PhoneOutgoing : c.outcome === "ANSWERED" ? (c.direction === "INBOUND" ? PhoneIncoming : PhoneOutgoing) : PhoneMissed;
          return (
            <div key={c.id} className="group flex gap-3 rounded-xl border border-border px-3 py-2.5">
              <span className={cn("grid size-8 shrink-0 place-items-center rounded-full", TONO[c.outcome])}>
                <Icono className="size-4" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-x-2 text-[13.5px] font-medium">
                  {c.direction === "INBOUND" ? "Recibida" : "Realizada"} · {sinAnotar ? "Falta anotar cómo le fue" : CALL_OUTCOME_LABEL[c.outcome]}
                  {c.durationSec ? <span className="text-[12px] font-normal text-muted">{duracion(c.durationSec)}</span> : null}
                </p>
                <p className="text-[12px] text-muted">
                  {miembros.get(c.userId)?.name ?? "Alguien del equipo"} · {fullDate(c.calledAt)}
                </p>
                {c.notes ? <p className="mt-1 text-[13px] break-words whitespace-pre-wrap text-foreground/90">{c.notes}</p> : null}
              </div>
              {puedeEditar && sinAnotar ? (
                <Button variant="secondary" size="sm" className="self-start" onClick={() => onRegistrar(c)}>
                  Completar
                </Button>
              ) : null}
              {puedeEditar ? (
                <button type="button" onClick={() => m.removeCall.mutate(c.id)} className="self-start rounded-md p-1.5 text-muted opacity-0 transition group-focus-within:opacity-100 group-hover:opacity-100 hover:bg-surface-2 hover:text-danger max-sm:opacity-100" aria-label="Quitar llamada">
                  <Trash2 className="size-3.5" />
                </button>
              ) : null}
            </div>
          );
        })}
      </div>
    </Card>
  );
}

/** Registrar una llamada: si fue hecha o recibida, cómo le fue, cuánto duró y qué se habló. */
/** Con `llamada`, completa (o corrige) esa llamada; sin ella, registra una nueva. */
export function RegistroLlamadaDialog({ open, onOpenChange, personId, llamada }: { open: boolean; onOpenChange: (v: boolean) => void; personId: string; llamada?: PersonCall | null }) {
  return open ? <RegistroContenido onOpenChange={onOpenChange} personId={personId} llamada={llamada ?? null} /> : null;
}

function RegistroContenido({ onOpenChange, personId, llamada }: { onOpenChange: (v: boolean) => void; personId: string; llamada: PersonCall | null }) {
  const m = useContactMutations(personId);
  const editando = !!llamada;
  const [direccion, setDireccion] = useState<CallDirection>(llamada?.direction ?? "OUTBOUND");
  const [resultado, setResultado] = useState<CallOutcome>(llamada && llamada.outcome !== "STARTED" ? llamada.outcome : "ANSWERED");
  const [min, setMin] = useState(llamada?.durationSec ? String(Math.floor(llamada.durationSec / 60)) : "");
  const [seg, setSeg] = useState(llamada?.durationSec ? String(llamada.durationSec % 60) : "");
  const [notas, setNotas] = useState(llamada?.notes ?? "");
  const duracionSeg = Math.min(24 * 3600, (Number(min) || 0) * 60 + (Number(seg) || 0));

  const datos = { outcome: resultado, durationSec: resultado === "ANSWERED" && duracionSeg > 0 ? duracionSeg : undefined, notes: notas.trim() || undefined };
  const guardar = () =>
    editando
      ? m.updateCall.mutate({ callId: llamada!.id, ...datos }, { onSuccess: () => onOpenChange(false) })
      : m.logCall.mutate(
      { direction: direccion, outcome: resultado, durationSec: resultado === "ANSWERED" && duracionSeg > 0 ? duracionSeg : undefined, notes: notas.trim() || undefined },
      { onSuccess: () => onOpenChange(false) },
    );
  const opcion = (activa: boolean) => cn("rounded-lg border px-3 py-1.5 text-[13px] font-medium transition", activa ? "border-brand/40 bg-brand/5 text-brand" : "border-border bg-surface text-foreground hover:bg-surface-2");

  return (
    <Dialog
      open
      onOpenChange={onOpenChange}
      title={editando ? "Completar llamada" : "Registrar llamada"}
      description="Anota cómo te fue para que todo el equipo lo sepa."
      className="max-w-lg"
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button variant="primary" onClick={guardar} loading={m.logCall.isPending || m.updateCall.isPending}>
            Guardar llamada
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {editando ? null : (
        <div className="flex gap-2" role="group" aria-label="Tipo de llamada">
          <button type="button" aria-pressed={direccion === "OUTBOUND"} onClick={() => setDireccion("OUTBOUND")} className={opcion(direccion === "OUTBOUND")}>
            Realizada
          </button>
          <button type="button" aria-pressed={direccion === "INBOUND"} onClick={() => setDireccion("INBOUND")} className={opcion(direccion === "INBOUND")}>
            Recibida
          </button>
        </div>
        )}
        <Field label="¿Cómo le fue?">
          <div className="flex flex-wrap gap-2" role="group" aria-label="Resultado">
            {RESULTADOS.map((r) => (
              <button key={r} type="button" aria-pressed={resultado === r} onClick={() => setResultado(r)} className={opcion(resultado === r)}>
                {CALL_OUTCOME_LABEL[r]}
              </button>
            ))}
          </div>
        </Field>
        {resultado === "ANSWERED" ? (
          <Field label="Duración">
            <div className="flex items-center gap-2">
              <Input type="number" min={0} max={999} inputMode="numeric" value={min} onChange={(e) => setMin(e.target.value)} placeholder="0" className="w-20" aria-label="Minutos" />
              <span className="text-sm text-muted">min</span>
              <Input type="number" min={0} max={59} inputMode="numeric" value={seg} onChange={(e) => setSeg(e.target.value)} placeholder="0" className="w-20" aria-label="Segundos" />
              <span className="text-sm text-muted">seg</span>
            </div>
          </Field>
        ) : null}
        <Field label="¿Qué se habló?">
          <Textarea value={notas} onChange={(e) => setNotas(e.target.value)} maxLength={2000} rows={3} placeholder="Acuerdos, dudas, próximos pasos…" />
        </Field>
      </div>
    </Dialog>
  );
}

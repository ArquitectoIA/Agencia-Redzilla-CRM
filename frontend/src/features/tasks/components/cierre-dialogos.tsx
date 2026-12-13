"use client";

import { useState } from "react";
import { format } from "date-fns";
import { es } from "date-fns/locale";
import { ClipboardCheck, History } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/primitives";
import { Dialog } from "@/components/ui/overlays";
import { useMemberMap } from "@/features/team";
import { cn } from "@/lib/utils";
import { useTaskMutations } from "../hooks/use-tasks";
import type { Task } from "../types";

const RESULTADOS = ["Contestó", "No contestó", "Agendó cita", "Pidió cotización", "Venta cerrada"];
const MOTIVOS = ["No le interesa", "No responde", "Duplicada", "Ya no aplica", "Otro motivo"];

function Opciones({ nombre, opciones, elegida, onElegir }: { nombre: string; opciones: string[]; elegida: string; onElegir: (v: string) => void }) {
  return (
    <div role="group" aria-label={nombre} className="flex flex-wrap gap-2">
      {opciones.map((o) => (
        <button key={o} type="button" aria-pressed={elegida === o} onClick={() => onElegir(elegida === o ? "" : o)} className={cn("rounded-full border px-3.5 py-1.5 text-[13px] font-semibold transition", elegida === o ? "border-brand bg-brand text-white" : "border-border-input text-muted hover:border-brand/50 hover:text-foreground")}>
          {o}
        </button>
      ))}
    </div>
  );
}

const unir = (opcion: string, detalle: string) => [opcion, detalle.trim()].filter(Boolean).join(" · ");

/** Al cerrar una tarea se puede anotar en qué quedó. Se puede saltar. */
export function ResultadoDialog({ t, onClose }: { t: Task; onClose: () => void }) {
  const { update } = useTaskMutations();
  const antes = RESULTADOS.find((r) => t.outcome?.startsWith(r)) ?? "";
  const [opcion, setOpcion] = useState(antes);
  const [detalle, setDetalle] = useState(t.outcome?.slice(antes.length).replace(/^ · /, "") ?? "");
  const texto = unir(opcion, detalle);
  return (
    <Dialog
      open
      onOpenChange={(v) => !v && onClose()}
      brand
      icon={<ClipboardCheck className="size-6" aria-hidden />}
      title="¿Cómo te fue?"
      description={t.title}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Omitir
          </Button>
          <Button variant="primary" disabled={!texto} loading={update.isPending} onClick={() => update.mutate({ id: t.id, outcome: texto }, { onSuccess: onClose })}>
            Guardar resultado
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <Opciones nombre="Resultado" opciones={RESULTADOS} elegida={opcion} onElegir={setOpcion} />
        <Textarea value={detalle} onChange={(e) => setDetalle(e.target.value)} aria-label="Detalle del resultado" placeholder="Algo más que convenga recordar (opcional)" maxLength={400} />
      </div>
    </Dialog>
  );
}

/** Antes de descartar se dice por qué. Al asesor le queda como solicitud para el gerente. */
export function DescartarDialog({ titulo, texto, pide, onConfirmar, onClose }: { titulo: string; texto: string; /** El asesor no descarta: pide aprobación. */ pide?: boolean; onConfirmar: (motivo: string) => void; onClose: () => void }) {
  const [opcion, setOpcion] = useState("");
  const [detalle, setDetalle] = useState("");
  return (
    <Dialog
      open
      onOpenChange={(v) => !v && onClose()}
      title={titulo}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button variant="danger" disabled={!opcion} onClick={() => onConfirmar(unir(opcion, detalle))}>
            {pide ? "Pedir aprobación" : "Descartar"}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <p className="text-sm text-muted">{texto}</p>
        <p className="text-[13px] font-medium">¿Por qué?</p>
        <Opciones nombre="Motivo" opciones={MOTIVOS} elegida={opcion} onElegir={setOpcion} />
        <Textarea value={detalle} onChange={(e) => setDetalle(e.target.value)} aria-label="Detalle del motivo" placeholder="Detalle (opcional)" maxLength={250} />
      </div>
    </Dialog>
  );
}

const ACCIONES: Record<string, string> = {
  creada: "Creó la tarea",
  cambio: "Cambió",
  hecha: "La marcó como hecha",
  resultado: "Anotó el resultado",
  descartada: "La descartó",
  "pidio-descartar": "Pidió descartarla",
  "descarte-rechazado": "No aprobó el descarte",
  recuperada: "La recuperó",
  fijada: "La fijó arriba",
  soltada: "Le quitó el fijado",
};

/** Quién hizo qué y cuándo, lo último primero. */
export function HistorialDialog({ t, onClose }: { t: Task; onClose: () => void }) {
  const members = useMemberMap();
  const cambios = [...(t.history ?? [])].reverse();
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()} brand icon={<History className="size-6" aria-hidden />} title="Historial" description={t.title}>
      {cambios.length ? (
        <ol className="space-y-3 border-l-2 border-brand/30 pl-4">
          {cambios.map((c, i) => (
            <li key={`${c.en}-${i}`} className="relative text-[13px]">
              <span className="absolute top-1.5 -left-[1.4rem] size-2.5 rounded-full bg-brand" aria-hidden />
              <p className="font-semibold">
                {ACCIONES[c.accion] ?? c.accion}
                {c.detalle ? <span className="font-normal">: {c.detalle}</span> : null}
              </p>
              <p className="text-[12px] text-muted">
                {(c.por && members.get(c.por)?.name) || "El sistema"} · {format(new Date(c.en), "d MMM, HH:mm", { locale: es })}
              </p>
            </li>
          ))}
        </ol>
      ) : (
        <p className="py-4 text-center text-sm text-muted">Esta tarea es anterior al historial: aquí aparecerá lo que cambie desde ahora.</p>
      )}
    </Dialog>
  );
}

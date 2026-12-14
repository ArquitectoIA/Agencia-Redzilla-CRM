"use client";

import { useState } from "react";
import { addDays, format, set } from "date-fns";
import { CalendarClock, Check, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/primitives";
import { Dialog } from "@/components/ui/overlays";
import { useSession } from "@/features/auth/store/session.store";
import { SelectorDeContactos } from "@/features/inbox/components/selector-de-contactos";
import { useMembers } from "@/features/team";
import { cn } from "@/lib/utils";
import { EQUIPOS, PRIORIDADES, REPETICIONES, TIPOS, equipoDe } from "../agenda";
import { avisosDe } from "../calendario";
import { useTaskMutations, useTasks } from "../hooks/use-tasks";
import { FECHAS_RAPIDAS } from "../fechas-rapidas";
import type { Task, TaskKind, TaskPriority, TaskRepeat, TaskTeam } from "../types";

const paraCampo = (d: Date) => format(d, "yyyy-MM-dd'T'HH:mm");

/** La fecha con la que abre una tarea nueva: el día elegido (a las 9, o en la próxima hora si hoy ya pasaron); si no, mañana a las 9. */
function fechaNueva(diaInicial?: Date) {
  const ahora = new Date();
  const finDelDia = diaInicial ? set(diaInicial, { hours: 23, minutes: 59 }) : null;
  if (diaInicial && finDelDia && finDelDia > ahora) {
    const nueve = set(diaInicial, { hours: 9, minutes: 0 });
    if (nueve > ahora) return nueve;
    const siguiente = set(ahora, { hours: ahora.getHours() + 1, minutes: 0 });
    return siguiente < finDelDia ? siguiente : finDelDia;
  }
  return set(addDays(ahora, 1), { hours: 9, minutes: 0 });
}

/** Crear una tarea (con `tarea` vacía) o editarla. Al cerrar se desmonta, así que siempre abre limpio. */
export function SeguimientoDialog({ tarea, diaInicial, esAsesor, onClose }: { tarea?: Task; diaInicial?: Date; /** El asesor agenda para sí mismo: no elige responsable. */ esAsesor?: boolean; onClose: () => void }) {
  const yo = useSession((s) => s.user?.id);
  const { data } = useMembers();
  const equipo = (data?.members ?? []).filter((m) => m.isActive && m.role !== "VIEWER");
  const { create, update } = useTaskMutations();
  const [titulo, setTitulo] = useState(tarea?.title ?? "");
  const [tipo, setTipo] = useState<TaskKind>(tarea?.kind ?? "SEGUIMIENTO");
  const [grupo, setGrupo] = useState<TaskTeam>(tarea ? equipoDe(tarea) : "VENTAS");
  const [cuando, setCuando] = useState(() => paraCampo(tarea ? new Date(tarea.dueAt) : fechaNueva(diaInicial)));
  const [responsable, setResponsable] = useState(tarea?.assigneeId ?? "");
  const [nota, setNota] = useState(tarea?.notes ?? "");
  const [prioridad, setPrioridad] = useState<TaskPriority>(tarea?.priority ?? "MEDIA");
  const [repite, setRepite] = useState<TaskRepeat | "">(tarea?.repeat ?? "");
  const [contacto, setContacto] = useState<Map<string, string>>(new Map());

  const listo = !!titulo.trim() && !!cuando;
  const abiertas = useTasks({ bucket: "open" });
  const avisos = cuando ? avisosDe(new Date(cuando), responsable || yo || "", abiertas.data ?? [], tarea?.id) : [];

  function guardar() {
    const dueAt = new Date(cuando).toISOString();
    const extras = { notes: nota.trim() || null, priority: prioridad, repeat: repite || null };
    if (tarea) update.mutate({ id: tarea.id, ...extras, title: titulo.trim(), dueAt, kind: tipo, team: grupo, assigneeId: responsable || undefined }, { onSuccess: onClose });
    else create.mutate({ ...extras, title: titulo.trim(), dueAt, kind: tipo, team: grupo, assigneeId: responsable || undefined, personId: [...contacto.keys()][0] }, { onSuccess: onClose });
  }

  return (
    <Dialog
      open
      onOpenChange={(v) => !v && onClose()}
      title={tarea ? "Editar tarea" : "Nueva tarea"}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button variant="primary" disabled={!listo} loading={create.isPending || update.isPending} onClick={guardar}>
            {tarea ? <Check /> : <CalendarClock />} {tarea ? "Guardar" : "Agendar"}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <div role="group" aria-label="Tipo de tarea" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {(Object.keys(TIPOS) as TaskKind[]).map((k) => {
            const { texto, icono: Icono, color } = TIPOS[k];
            return (
              <button key={k} type="button" aria-pressed={tipo === k} onClick={() => setTipo(k)} className={cn("flex flex-col items-center gap-1 rounded-xl border-2 py-2 text-[12px] font-semibold transition", tipo !== k && "border-border text-muted hover:bg-surface-2")} style={tipo === k ? { borderColor: color, color, background: `color-mix(in oklab, ${color} 8%, transparent)` } : undefined}>
                <Icono className="size-4" aria-hidden /> {texto}
              </button>
            );
          })}
        </div>
        <Field label="¿Qué hay que hacer?">
          <Input value={titulo} onChange={(e) => setTitulo(e.target.value)} autoFocus placeholder={TIPOS[tipo].ejemplo} maxLength={200} />
        </Field>
        <Field label="¿Para cuándo?">
          <Input type="datetime-local" value={cuando} onChange={(e) => setCuando(e.target.value)} />
          {avisos.length ? (
            <ul role="status" aria-label="Avisos de la fecha" className="mt-2 space-y-1 rounded-xl border border-warning bg-warning/10 px-3 py-2 text-[12.5px]">
              {avisos.map((a) => (
                <li key={a} className="flex items-start gap-1.5">
                  <TriangleAlert className="mt-0.5 size-3.5 shrink-0 text-warning" aria-hidden /> {a}
                </li>
              ))}
            </ul>
          ) : null}
          <div className="mt-2 flex flex-wrap gap-1.5">
            {FECHAS_RAPIDAS.map((f) => (
              <button key={f.texto} type="button" onClick={() => setCuando(paraCampo(f.aplicar(cuando ? new Date(cuando) : new Date())))} className="rounded-lg border border-border px-2.5 py-1 text-[12px] font-medium text-muted transition hover:bg-surface-2 hover:text-foreground">
                {f.texto}
              </button>
            ))}
          </div>
        </Field>
        <Field label="Nota (opcional)">
          <Textarea value={nota} onChange={(e) => setNota(e.target.value)} aria-label="Nota" placeholder="Lo que conviene recordar" maxLength={2000} />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Prioridad">
            <Select value={prioridad} onChange={(e) => setPrioridad(e.target.value as TaskPriority)} aria-label="Prioridad">
              {Object.entries(PRIORIDADES).map(([valor, texto]) => (
                <option key={valor} value={valor}>
                  {texto}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Se repite">
            <Select value={repite} onChange={(e) => setRepite(e.target.value as TaskRepeat | "")} aria-label="Se repite">
              <option value="">No se repite</option>
              {Object.entries(REPETICIONES).map(([valor, texto]) => (
                <option key={valor} value={valor}>
                  {texto}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <div className={cn("grid gap-3", !esAsesor && "sm:grid-cols-2")}>
          <Field label="Equipo">
            <Select value={grupo} onChange={(e) => setGrupo(e.target.value as TaskTeam)}>
              {Object.entries(EQUIPOS).map(([valor, texto]) => (
                <option key={valor} value={valor}>
                  {texto}
                </option>
              ))}
            </Select>
          </Field>
          {esAsesor ? null : (
            <Field label="Asignado">
              <Select value={responsable || yo || ""} onChange={(e) => setResponsable(e.target.value)}>
                {equipo.map((m) => (
                  <option key={m.userId} value={m.userId}>
                    {m.userId === yo ? `${m.name} (yo)` : m.name}
                  </option>
                ))}
              </Select>
            </Field>
          )}
        </div>
        {tarea ? (
          tarea.person?.name ? (
            <p className="text-sm text-muted">
              Contacto: <strong className="text-foreground">{tarea.person.name}</strong>
            </p>
          ) : null
        ) : (
          <div>
            <p className="mb-1.5 text-[13px] font-medium">Contacto (opcional)</p>
            {/* Un solo contacto: el último que se marque reemplaza al anterior. */}
            <SelectorDeContactos elegidos={contacto} onChange={(m) => setContacto(new Map([...m].slice(-1)))} />
          </div>
        )}
      </div>
    </Dialog>
  );
}

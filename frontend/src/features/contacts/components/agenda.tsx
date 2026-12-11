"use client";

import { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Bell, CalendarPlus, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/overlays";
import { Card, CardHeader, Field, Input, Select } from "@/components/ui/primitives";
import { useSession } from "@/features/auth/store/session.store";
import { useMembers, useMemberMap } from "@/features/team";
import { useTaskMutations } from "@/features/tasks/hooks/use-tasks";
import type { Task } from "@/features/tasks/types";
import { cn } from "@/lib/utils";
import { contactKeys } from "../hooks/use-contacts";
import type { PersonCall } from "../types";
import { CalendarioMes, claveDia, mayuscula } from "./calendario-mes";

const HORA = new Intl.DateTimeFormat("es-CO", { hour: "numeric", minute: "2-digit" });
const MES = new Intl.DateTimeFormat("es-CO", { month: "short" });
const DIA_SEMANA = new Intl.DateTimeFormat("es-CO", { weekday: "long" });
const FECHA_LARGA = new Intl.DateTimeFormat("es-CO", { weekday: "long", day: "numeric", month: "long" });

/** Fecha + «HH:MM» (hora local) como instante. */
const unir = (dia: Date, hora: string) => {
  const [h, m] = hora.split(":").map(Number);
  return new Date(dia.getFullYear(), dia.getMonth(), dia.getDate(), h || 0, m || 0, 0, 0);
};

const mañana9 = () => {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return d;
};

/** Agendar un seguimiento para este cliente: se elige el día en el calendario, la hora y de qué se trata. */
export function AgendaDialog({ open, onOpenChange, personId, tareas, llamadas }: { open: boolean; onOpenChange: (v: boolean) => void; personId: string; tareas: Task[]; llamadas: PersonCall[] }) {
  return open ? <AgendaContenido onOpenChange={onOpenChange} personId={personId} tareas={tareas} llamadas={llamadas} /> : null;
}

function AgendaContenido({ onOpenChange, personId, tareas, llamadas }: { onOpenChange: (v: boolean) => void; personId: string; tareas: Task[]; llamadas: PersonCall[] }) {
  const qc = useQueryClient();
  const acc = useSession((s) => s.activeAccountId);
  const { data } = useMembers();
  const equipo = (data?.members ?? []).filter((m) => m.isActive && m.role !== "VIEWER");
  const { create } = useTaskMutations();
  const [dia, setDia] = useState(() => mañana9());
  const [hora, setHora] = useState("09:00");
  const [titulo, setTitulo] = useState("");
  const [responsable, setResponsable] = useState("");
  // «Avísame»: además de quedar agendado, llega una notificación a la hora; opcionalmente solo si el cliente no ha escrito.
  const [avisar, setAvisar] = useState(false);
  const [soloSiNoResponde, setSoloSiNoResponde] = useState(false);

  const abiertas = tareas.filter((t) => t.status === "OPEN");
  const marcados = useMemo(() => new Set([...abiertas.map((t) => claveDia(new Date(t.dueAt))), ...llamadas.map((c) => claveDia(new Date(c.calledAt)))]), [abiertas, llamadas]);
  const delDia = abiertas.filter((t) => claveDia(new Date(t.dueAt)) === claveDia(dia));
  const cuando = unir(dia, hora);
  const [ahora] = useState(() => Date.now()); // el momento en que se abrió: las horas anteriores no se pueden agendar
  const enPasado = cuando.getTime() <= ahora;

  const preset = (dias: number, h = "09:00") => {
    const d = new Date();
    d.setDate(d.getDate() + dias);
    setDia(d);
    setHora(h);
  };

  function agendar() {
    create.mutate(
      { title: titulo.trim(), dueAt: cuando.toISOString(), personId, assigneeId: responsable || undefined, isReminder: avisar || undefined, onlyIfNoReply: avisar && soloSiNoResponde ? true : undefined },
      {
        onSuccess: () => {
          qc.invalidateQueries({ queryKey: contactKeys.all(acc) });
          onOpenChange(false);
        },
      },
    );
  }

  return (
    <Dialog
      open
      onOpenChange={onOpenChange}
      title="Agendar Seguimiento"
      description="Elige el día en el calendario, la hora y qué hay que hacer."
      className="max-w-2xl"
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button variant="primary" onClick={agendar} loading={create.isPending} disabled={!titulo.trim() || enPasado}>
            <CalendarPlus /> Agendar
          </Button>
        </>
      }
    >
      <div className="grid gap-5 sm:grid-cols-[minmax(0,17rem)_1fr]">
        <div className="space-y-3">
          <CalendarioMes valor={dia} onChange={setDia} marcados={marcados} desde={new Date()} />
          <div className="flex flex-wrap gap-1.5">
            {[
              ["Mañana", () => preset(1)],
              ["En 3 días", () => preset(3)],
              ["En 1 semana", () => preset(7)],
            ].map(([t, fn]) => (
              <button key={t as string} type="button" onClick={fn as () => void} className="rounded-lg border border-border px-2.5 py-1 text-[12px] font-medium text-muted transition hover:bg-surface-2 hover:text-foreground">
                {t as string}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-3">
          <p className="text-sm font-semibold">{mayuscula(FECHA_LARGA.format(dia))}</p>
          {delDia.length > 0 ? (
            <ul className="space-y-1 rounded-xl bg-surface-2 p-2.5 text-[12.5px]">
              {delDia.map((t) => (
                <li key={t.id} className="flex gap-2">
                  <span className="font-medium tabular">{HORA.format(new Date(t.dueAt))}</span>
                  <span className="truncate text-muted">{t.title}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-[12.5px] text-muted">Nada agendado este día.</p>
          )}
          <Field label="Hora">
            <Input type="time" value={hora} onChange={(e) => setHora(e.target.value || "09:00")} />
          </Field>
          <Field label="Descripción">
            <Input value={titulo} onChange={(e) => setTitulo(e.target.value)} maxLength={200} placeholder="Ej. Llamar para confirmar la cotización" autoFocus />
          </Field>
          <Field label="Responsable">
            <Select value={responsable} onChange={(e) => setResponsable(e.target.value)}>
              <option value="">Yo</option>
              {equipo.map((m) => (
                <option key={m.userId} value={m.userId}>
                  {m.name}
                </option>
              ))}
            </Select>
          </Field>
          <div className="space-y-1.5 rounded-xl border border-border p-3">
            <label className="flex cursor-pointer items-start gap-2.5 text-[13px]">
              <input type="checkbox" checked={avisar} onChange={(e) => setAvisar(e.target.checked)} className="mt-0.5 size-4 accent-[var(--color-primary,#e11d2e)]" />
              <span>
                <span className="flex items-center gap-1.5 font-medium">
                  <Bell className="size-3.5 text-brand" /> Avisarme a esa hora
                </span>
                <span className="block text-[12px] text-muted">Te llega una notificación para que no se te pase.</span>
              </span>
            </label>
            {avisar ? (
              <label className="ml-6.5 flex cursor-pointer items-start gap-2.5 text-[12.5px]">
                <input type="checkbox" checked={soloSiNoResponde} onChange={(e) => setSoloSiNoResponde(e.target.checked)} className="mt-0.5 size-4 accent-[var(--color-primary,#e11d2e)]" />
                <span>Solo si el cliente no ha respondido para entonces</span>
              </label>
            ) : null}
          </div>
          {enPasado ? <p className="text-[12.5px] text-warning">Elige una hora que todavía no haya pasado.</p> : null}
        </div>
      </div>
    </Dialog>
  );
}

/** «Seguimientos» de la hoja de vida: lo que hay agendado con este cliente, con el botón para agendar más. */
export function SeguimientosCard({ tareas, puedeEditar, onAgendar, personId }: { tareas: Task[]; puedeEditar: boolean; onAgendar: () => void; personId: string }) {
  const qc = useQueryClient();
  const acc = useSession((s) => s.activeAccountId);
  const miembros = useMemberMap();
  const { complete } = useTaskMutations();
  // Animación 4: la tarjeta marcada como hecha se desliza hacia afuera y luego se completa.
  const [saliendo, setSaliendo] = useState<Set<string>>(new Set());
  const hecho = (id: string) => {
    if (saliendo.has(id)) return; // un segundo clic no vuelve a completarla
    setSaliendo((s) => new Set(s).add(id));
    setTimeout(
      () =>
        complete.mutate(
          { id },
          {
            onSuccess: () => qc.invalidateQueries({ queryKey: ["contacts", acc] }),
            // Si no se pudo completar, la tarjeta vuelve a verse: la tarea sigue abierta.
            onError: () => setSaliendo((s) => { const n = new Set(s); n.delete(id); return n; }),
          },
        ),
      340,
    );
  };
  const abiertas = tareas.filter((t) => t.status === "OPEN").sort((a, b) => new Date(a.dueAt).getTime() - new Date(b.dueAt).getTime());
  void personId;
  const [ahora] = useState(() => Date.now());

  return (
    <Card>
      <CardHeader
        title="Seguimientos"
        description="Lo que está agendado con este cliente"
        action={
          puedeEditar ? (
            <Button variant="secondary" size="sm" onClick={onAgendar}>
              <CalendarPlus /> Agendar
            </Button>
          ) : null
        }
      />
      <div className="space-y-2 p-3">
        {abiertas.length === 0 ? <p className="px-2 py-3 text-sm text-muted">No hay seguimientos pendientes.</p> : null}
        {abiertas.map((t) => {
          const fecha = new Date(t.dueAt);
          const vencido = fecha.getTime() < ahora;
          return (
            <div key={t.id} className={cn("group flex items-center gap-3 rounded-xl border border-border px-3 py-2.5 transition hover:border-brand/30 hover:bg-surface-2/50", saliendo.has(t.id) && "anim-4-sale")}>
              {/* Como una hoja de calendario: el mes arriba y el día grande */}
              <div className={cn("w-12 shrink-0 overflow-hidden rounded-lg border text-center", vencido ? "border-border" : "border-brand/25")} aria-hidden>
                <p className={cn("py-0.5 text-[10px] leading-none font-bold tracking-wider uppercase", vencido ? "bg-surface-2 text-muted" : "bg-brand text-white")}>{MES.format(fecha).replace(".", "")}</p>
                <p className="py-1 text-[18px] leading-none font-bold tabular-nums">{fecha.getDate()}</p>
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13.5px] font-semibold">{t.title}</p>
                <p className="truncate text-[12px] text-muted">
                  {DIA_SEMANA.format(fecha)} · {HORA.format(fecha)} · {miembros.get(t.assigneeId)?.name ?? "Sin responsable"}
                </p>
                {vencido || t.isReminder ? (
                  <p className="mt-0.5 flex items-center gap-1 text-[11.5px]">
                    {vencido ? <span className="font-medium text-danger">Pasó la fecha</span> : null}
                    {t.isReminder ? (
                      <span className="inline-flex items-center gap-1 text-muted">
                        <Bell className="size-3" aria-hidden /> {t.onlyIfNoReply ? "Aviso si no responde" : "Con aviso"}
                      </span>
                    ) : null}
                  </p>
                ) : null}
              </div>
              {puedeEditar ? (
                <button
                  type="button"
                  onClick={() => hecho(t.id)}
                  disabled={saliendo.has(t.id)}
                  className="grid size-8 shrink-0 cursor-pointer place-items-center rounded-full border border-border text-muted transition hover:border-emerald-500 hover:bg-emerald-500 hover:text-white"
                  aria-label="Marcar como hecho"
                  title="Marcar como hecho"
                >
                  <Check className="size-4" />
                </button>
              ) : null}
            </div>
          );
        })}
      </div>
    </Card>
  );
}

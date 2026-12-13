"use client";

import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { CalendarClock, Check, CircleX, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/primitives";
import { useSession } from "@/features/auth/store/session.store";
import { useMembers } from "@/features/team";
import { tasksService } from "../api/tasks.service";
import { taskKeys } from "../hooks/use-tasks";
import { DescartarDialog } from "./cierre-dialogos";

/** Lo que se hace con varias tareas a la vez. Cada una se guarda por separado: si alguna falla, las demás quedan. */
export function BarraSeleccion({ ids, esAsesor, onTodas, onClose }: { ids: string[]; esAsesor: boolean; onTodas: () => void; onClose: () => void }) {
  const qc = useQueryClient();
  const acc = useSession((s) => s.activeAccountId);
  const { data } = useMembers();
  const equipo = (data?.members ?? []).filter((m) => m.isActive && m.role !== "VIEWER");
  const [trabajando, setTrabajando] = useState(false);
  const [descartando, setDescartando] = useState(false);
  const [fecha, setFecha] = useState("");
  const cuantas = `${ids.length} ${ids.length === 1 ? "tarea" : "tareas"}`;

  async function aplicar(hacer: (id: string) => Promise<unknown>, listo: string) {
    setTrabajando(true);
    const res = await Promise.allSettled(ids.map(hacer));
    await qc.invalidateQueries({ queryKey: taskKeys.all(acc) });
    const fallaron = res.filter((r) => r.status === "rejected").length;
    if (fallaron) toast.error(`No se pudo con ${fallaron} de ${ids.length}`);
    else toast.success(listo);
    onClose();
  }

  const sin = !ids.length || trabajando;
  return (
    <div role="region" aria-label="Tareas seleccionadas" className="sticky bottom-3 z-20 flex flex-wrap items-center gap-2 rounded-2xl border border-brand/40 bg-surface p-3 shadow-pop max-md:bottom-[calc(5.25rem+env(safe-area-inset-bottom))]">
      <p className="text-[13px] font-semibold">{ids.length} seleccionadas</p>
      <Button size="sm" variant="ghost" onClick={onTodas}>
        Todas
      </Button>
      <span className="ml-auto" />
      <Button size="sm" variant="primary" disabled={sin} onClick={() => void aplicar((id) => tasksService.complete(id), `Listo: ${cuantas} como hechas`)}>
        <Check /> Hechas
      </Button>
      <span className="flex items-center gap-1">
        <Input type="datetime-local" value={fecha} onChange={(e) => setFecha(e.target.value)} aria-label="Nueva fecha para las seleccionadas" className="h-8 w-48 text-[12px]" />
        <Button size="sm" variant="secondary" disabled={sin || !fecha} onClick={() => void aplicar((id) => tasksService.update(id, { dueAt: new Date(fecha).toISOString() }), `Nueva fecha para ${cuantas}`)}>
          <CalendarClock /> Mover
        </Button>
      </span>
      {esAsesor ? null : (
        <Select value="" disabled={sin} aria-label="Asignar las seleccionadas" className="h-8 w-40 text-[12px]" onChange={(e) => void aplicar((id) => tasksService.update(id, { assigneeId: e.target.value }), `Reasignadas ${cuantas}`)}>
          <option value="">Asignar a…</option>
          {equipo.map((m) => (
            <option key={m.userId} value={m.userId}>
              {m.name}
            </option>
          ))}
        </Select>
      )}
      <Button size="sm" variant="ghost" disabled={sin} onClick={() => setDescartando(true)}>
        <CircleX /> Descartar
      </Button>
      <Button size="icon-sm" variant="ghost" onClick={onClose} aria-label="Salir de la selección" title="Salir">
        <X />
      </Button>
      {descartando ? (
        <DescartarDialog
          titulo={`¿Descartar ${cuantas}?`}
          texto={esAsesor ? "Quedan pendientes hasta que el gerente lo apruebe." : "Pasan a «Descartadas». Si fue un error, se pueden recuperar desde ahí."}
          pide={esAsesor}
          onClose={() => setDescartando(false)}
          onConfirmar={(motivo) => {
            setDescartando(false);
            void aplicar((id) => tasksService.complete(id, "DISMISSED", motivo), esAsesor ? "Enviado para aprobar" : `Descartadas ${cuantas}`);
          }}
        />
      ) : null}
    </div>
  );
}

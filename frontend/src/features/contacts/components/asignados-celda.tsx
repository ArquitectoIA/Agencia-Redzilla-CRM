"use client";

import { Check, ChevronDown, Plus, UserRound } from "lucide-react";
import { Popover } from "@/components/ui/overlays";
import { Avatar } from "@/components/ui/primitives";
import { useMembers } from "@/features/team";
import { cn } from "@/lib/utils";
import { useListaActions } from "../hooks/use-contacts";

/**
 * Responsable de un contacto: una sola persona. En la lista se ve su círculo (con el nombre al pasar el cursor); en la hoja de
 * vida, su nombre. Quien gestiona el equipo puede abrirlo y cambiarla (o dejar el contacto sin responsable).
 */
export function AsignadosCelda({ personId, ownerId, assigneeIds, puedeAsignar, variante = "celda" }: { personId: string; ownerId: string | null; assigneeIds: string[]; puedeAsignar: boolean; variante?: "celda" | "texto" }) {
  const { data } = useMembers();
  const { asignados } = useListaActions();
  const miembros = data?.members ?? [];
  const activos = miembros.filter((m) => m.isActive && m.role !== "VIEWER");
  // Un solo responsable. Si un contacto antiguo trae varios, el principal es el primero.
  const actualId = ownerId ?? assigneeIds[0] ?? null;
  const actual = miembros.find((m) => m.userId === actualId);

  const contenido =
    variante === "texto" ? (
      <span className="inline-flex items-center gap-1">
        <UserRound className="size-3.5" /> {actual?.name ?? "Sin responsable"}
        {puedeAsignar ? <ChevronDown className="size-3 opacity-60" aria-hidden /> : null}
      </span>
    ) : actual ? (
      <span title={actual.name} className="block rounded-full ring-2 ring-surface">
        <Avatar name={actual.name} src={actual.avatarUrl} size={30} />
      </span>
    ) : (
      <span className="flex size-8 items-center justify-center rounded-full border border-dashed border-border text-muted" title="Sin asignar">
        {puedeAsignar ? <Plus className="size-4" aria-hidden /> : "—"}
      </span>
    );

  if (!puedeAsignar) return <span aria-label={actual?.name ?? "Sin asignar"}>{contenido}</span>;

  const elegir = (userId: string | null) => asignados.mutate({ personId, assigneeIds: userId ? [userId] : [] });
  const fila = "flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-surface-2 disabled:opacity-60";
  const marca = (on: boolean) => (
    <span className={cn("flex size-5 shrink-0 items-center justify-center rounded-full border", on ? "border-brand bg-brand text-white" : "border-border")}>{on ? <Check className="size-3" strokeWidth={3} /> : null}</span>
  );

  return (
    <span onClick={(e) => e.stopPropagation()}>
      <Popover
        label="Responsable"
        className="w-64 p-1.5"
        trigger={
          <button
            type="button"
            aria-label={actual ? `Responsable: ${actual.name}. Cambiar` : "Asignar responsable"}
            className={cn("outline-offset-2 transition", variante === "texto" ? "rounded-md px-1 py-0.5 hover:bg-surface-2 hover:text-foreground" : "rounded-full p-0.5 hover:bg-surface-2")}
          >
            {contenido}
          </button>
        }
      >
        <p className="px-2 pt-1 pb-1.5 text-[12px] text-muted">Elige a la persona responsable de este contacto.</p>
        <ul role="radiogroup" aria-label="Equipo" className="max-h-64 space-y-0.5 overflow-y-auto">
          <li>
            <button type="button" role="radio" aria-checked={!actualId} disabled={asignados.isPending} onClick={() => elegir(null)} className={fila}>
              <span className="size-[26px] shrink-0" aria-hidden />
              <span className="flex-1 truncate text-muted">Sin asignar</span>
              {marca(!actualId)}
            </button>
          </li>
          {activos.map((m) => (
            <li key={m.userId}>
              <button type="button" role="radio" aria-checked={m.userId === actualId} disabled={asignados.isPending} onClick={() => elegir(m.userId)} className={fila}>
                <Avatar name={m.name} src={m.avatarUrl} size={26} />
                <span className="flex-1 truncate">{m.name}</span>
                {marca(m.userId === actualId)}
              </button>
            </li>
          ))}
        </ul>
      </Popover>
    </span>
  );
}

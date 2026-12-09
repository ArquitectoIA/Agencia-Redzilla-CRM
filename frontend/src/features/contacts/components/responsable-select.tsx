"use client";

import { ChevronDown } from "lucide-react";
import { useMembers } from "@/features/team";
import { cn } from "@/lib/utils";
import { useListaActions } from "../hooks/use-contacts";

/**
 * Responsable de un contacto, editable desde la lista (quien gestiona el equipo): se elige a la persona del equipo y se guarda
 * al instante. Para quien no puede reasignar, solo el nombre.
 */
export function ResponsableSelect({ personId, ownerId, puedeAsignar }: { personId: string; ownerId: string | null; puedeAsignar: boolean }) {
  const { data } = useMembers();
  const { asignar } = useListaActions();
  const miembros = (data?.members ?? []).filter((m) => m.isActive && m.role !== "VIEWER");
  const actual = (data?.members ?? []).find((m) => m.userId === ownerId);

  if (!puedeAsignar) return <span className="text-muted">{actual?.name ?? "—"}</span>;

  // Si quien es responsable hoy ya no está activo, se mantiene como opción para que el campo no mienta.
  const opciones = actual && !miembros.some((m) => m.userId === actual.userId) ? [actual, ...miembros] : miembros;
  return (
    <span className="relative inline-flex items-center" onClick={(e) => e.stopPropagation()}>
      <select
        aria-label="Responsable del contacto"
        value={ownerId ?? ""}
        disabled={asignar.isPending}
        onChange={(e) => asignar.mutate({ personId, ownerId: e.target.value || null })}
        className={cn(
          "h-8 max-w-44 cursor-pointer appearance-none truncate rounded-lg border border-transparent bg-transparent py-0 pr-7 pl-2 text-sm transition",
          "hover:border-border hover:bg-surface-2 focus-visible:border-border focus-visible:bg-surface focus-visible:outline-none disabled:opacity-60",
          ownerId ? "text-foreground" : "text-muted",
        )}
      >
        <option value="">Sin responsable</option>
        {opciones.map((m) => (
          <option key={m.userId} value={m.userId}>
            {m.name}
          </option>
        ))}
      </select>
      <ChevronDown className="pointer-events-none absolute right-2 size-3.5 text-muted" aria-hidden />
    </span>
  );
}

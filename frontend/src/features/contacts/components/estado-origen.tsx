"use client";

import { useState, type ReactNode } from "react";
import { Check, ChevronDown } from "lucide-react";
import { Popover } from "@/components/ui/overlays";
import { cn } from "@/lib/utils";
import { useListaActions } from "../hooks/use-contacts";
import { OrigenIcono } from "./origen-icono";
import { STATUS_COLOR, STATUS_LABEL, STATUS_ORDER, type PersonSource, type PersonStatus } from "../types";

/** Estado del cliente como píldora: solo borde y texto del color del estado, sin relleno. */
export function EstadoChip({ status, className, children }: { status: PersonStatus; className?: string; children?: ReactNode }) {
  const c = STATUS_COLOR[status];
  return (
    <span className={cn("inline-flex h-7 items-center gap-1.5 rounded-full border-[1.6px] px-3 text-[12.5px] font-semibold whitespace-nowrap", className)} style={{ borderColor: c, color: c }}>
      {STATUS_LABEL[status]}
      {children}
    </span>
  );
}

/** Estado editable: la píldora abre una lista con punto de color y marca en el actual; se guarda al elegir. Sin permiso, solo la píldora. */
export function EstadoSelect({ personId, status, puedeEditar }: { personId: string; status: PersonStatus; puedeEditar: boolean }) {
  const { cambiarEstado } = useListaActions();
  const [abierto, setAbierto] = useState(false);
  if (!puedeEditar) return <EstadoChip status={status} />;
  return (
    <span onClick={(e) => e.stopPropagation()}>
      <Popover
        open={abierto}
        onOpenChange={setAbierto}
        label="Estado del cliente"
        className="w-48 p-1.5"
        trigger={
          <button type="button" aria-label={`Estado del cliente: ${STATUS_LABEL[status]}. Cambiar`} disabled={cambiarEstado.isPending} className="group inline-flex items-center rounded-full outline-offset-2 disabled:opacity-60">
            <EstadoChip status={status} className="pr-2 transition group-hover:brightness-95">
              <ChevronDown className="size-3 opacity-70" aria-hidden />
            </EstadoChip>
          </button>
        }
      >
        <ul role="listbox" aria-label="Estado del cliente">
          {STATUS_ORDER.map((s) => (
            <li key={s}>
              <button
                type="button"
                role="option"
                aria-selected={s === status}
                className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm hover:bg-surface-2"
                onClick={() => {
                  setAbierto(false);
                  if (s !== status) cambiarEstado.mutate({ personId, status: s });
                }}
              >
                <span className="size-2 shrink-0 rounded-full" style={{ background: STATUS_COLOR[s] }} aria-hidden />
                <span className="flex-1">{STATUS_LABEL[s]}</span>
                {s === status ? <Check className="size-4 text-brand" aria-hidden /> : null}
              </button>
            </li>
          ))}
        </ul>
      </Popover>
    </span>
  );
}

/** De dónde llegó el contacto: solo el ícono del canal (el nombre sale al pasar el cursor). */
export function OrigenChip({ source }: { source: PersonSource | null }) {
  if (!source) return <span className="text-muted">—</span>;
  return <OrigenIcono source={source} />;
}

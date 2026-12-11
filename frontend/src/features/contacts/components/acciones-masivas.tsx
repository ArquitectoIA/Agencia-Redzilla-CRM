"use client";

import { useState, type ReactNode } from "react";
import { Download, Tag, TagsIcon, Trash2, UserRound, X, Flag } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, Popover } from "@/components/ui/overlays";
import { Input } from "@/components/ui/primitives";
import { useMembers } from "@/features/team";
import { useBulk } from "../hooks/use-contacts";
import { STATUS_COLOR, STATUS_LABEL, STATUS_ORDER, type BulkAction, type ContactFilters } from "../types";

type Destino = { ids: string[] } | { filter: Partial<ContactFilters> };
interface Opcion {
  key: string;
  label: string;
  color?: string;
  accion: BulkAction;
  resumen: string;
}

/** Un botón que abre una lista de opciones; al elegir una se pide la acción (y se cierra). */
function Elegir({ icono, titulo, opciones, onElegir, buscable }: { icono: ReactNode; titulo: string; opciones: Opcion[]; onElegir: (o: Opcion) => void; buscable?: boolean }) {
  const [abierto, setAbierto] = useState(false);
  const [filtro, setFiltro] = useState("");
  const visibles = opciones.filter((o) => o.label.toLowerCase().includes(filtro.trim().toLowerCase()));
  return (
    <Popover
      open={abierto}
      onOpenChange={(v) => {
        setAbierto(v);
        if (!v) setFiltro("");
      }}
      label={titulo}
      side="top"
      className="w-60"
      trigger={
        <Button size="sm" variant="ghost" className="rounded-full text-white hover:bg-white/15 hover:text-white" aria-label={titulo}>
          {icono} <span className="hidden lg:inline">{titulo}</span>
        </Button>
      }
    >
      {buscable ? <Input autoFocus value={filtro} onChange={(e) => setFiltro(e.target.value)} placeholder="Buscar" aria-label={`Buscar para ${titulo.toLowerCase()}`} className="mb-2 h-8" /> : null}
      <ul className="max-h-60 space-y-0.5 overflow-y-auto">
        {visibles.length === 0 ? <li className="px-2 py-3 text-center text-[12.5px] text-muted">Sin resultados</li> : null}
        {visibles.map((o) => (
          <li key={o.key}>
            <button
              type="button"
              className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-surface-2"
              onClick={() => {
                setAbierto(false);
                onElegir(o);
              }}
            >
              {o.color ? <span className="size-2.5 shrink-0 rounded-full" style={{ background: o.color }} aria-hidden /> : null}
              <span className="truncate">{o.label}</span>
            </button>
          </li>
        ))}
      </ul>
    </Popover>
  );
}

/**
 * Barra de acciones sobre los contactos elegidos (o sobre todos los que coinciden con los filtros): etiquetar, quitar etiqueta,
 * asignar responsable, cambiar estado, exportar y eliminar. Cuando la acción alcanza a todo lo filtrado (no solo lo que se ve en
 * pantalla) se pide confirmar antes, diciendo a cuántos llega.
 */
export function AccionesMasivas({
  destino,
  cantidad,
  etiquetas,
  onLimpiar,
  onExportar,
  onEliminar,
}: {
  destino: Destino;
  cantidad: number;
  etiquetas: { id: string; name: string; color: string }[];
  onLimpiar: () => void;
  onExportar: () => void;
  /** Solo cuando se eligieron contactos a mano: eliminar «todo lo filtrado» de un clic no se ofrece. */
  onEliminar?: () => void;
}) {
  const { data } = useMembers();
  const bulk = useBulk();
  const [pendiente, setPendiente] = useState<Opcion | null>(null);
  const sobreTodo = "filter" in destino;
  const equipo = (data?.members ?? []).filter((m) => m.isActive && m.role !== "VIEWER");
  const n = new Intl.NumberFormat("es-CO").format(cantidad);

  const pedir = (o: Opcion) => (sobreTodo ? setPendiente(o) : bulk.mutate({ target: destino, action: o.accion }));
  const etiquetaOps = (tipo: "addTag" | "removeTag"): Opcion[] =>
    etiquetas.map((t) => ({ key: t.id, label: t.name, color: t.color, accion: { type: tipo, tagId: t.id }, resumen: tipo === "addTag" ? `ponerles la etiqueta «${t.name}»` : `quitarles la etiqueta «${t.name}»` }));
  const asignarOps: Opcion[] = [
    ...equipo.map((m) => ({ key: m.userId, label: m.name, accion: { type: "assign", ownerId: m.userId } as BulkAction, resumen: `asignarlos a ${m.name}` })),
    { key: "none", label: "Sin responsable", accion: { type: "assign", ownerId: null } as BulkAction, resumen: "dejarlos sin responsable" },
  ];
  const estadoOps: Opcion[] = STATUS_ORDER.map((s) => ({ key: s, label: STATUS_LABEL[s], color: STATUS_COLOR[s], accion: { type: "status", status: s } as BulkAction, resumen: `marcarlos como «${STATUS_LABEL[s]}»` }));

  return (
    <>
      <div role="toolbar" aria-label="Acciones sobre los contactos elegidos" className="animate-slide-up fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] left-1/2 z-40 flex max-w-[calc(100vw-1.5rem)] md:bottom-6 -translate-x-1/2 items-center gap-1 rounded-full border border-white/10 bg-neutral-900 py-2 pr-2 pl-4 text-[13px] text-white shadow-pop">
        <span aria-live="polite" className="mr-2 flex items-center gap-2 leading-tight">
          <span className="flex min-w-8 items-center justify-center rounded-full bg-white/15 px-2 py-1 text-sm font-semibold tabular-nums">{cantidad}</span>
          <span className="hidden text-white/70 sm:inline">{sobreTodo ? "coinciden" : cantidad === 1 ? "Seleccionado" : "Seleccionados"}</span>
        </span>
        <Elegir icono={<Tag />} titulo="Etiquetar" buscable opciones={etiquetaOps("addTag")} onElegir={pedir} />
        <Elegir icono={<TagsIcon />} titulo="Quitar etiqueta" buscable opciones={etiquetaOps("removeTag")} onElegir={pedir} />
        <Elegir icono={<UserRound />} titulo="Asignar a" buscable={equipo.length > 8} opciones={asignarOps} onElegir={pedir} />
        <Elegir icono={<Flag />} titulo="Embudo" opciones={estadoOps} onElegir={pedir} />
        <Button size="sm" variant="ghost" className="rounded-full text-white hover:bg-white/15 hover:text-white" aria-label="Exportar" onClick={onExportar}>
          <Download /> <span className="hidden lg:inline">Exportar</span>
        </Button>
        {onEliminar ? (
          <Button size="sm" variant="ghost" className="rounded-full text-red-400 hover:bg-red-500/20 hover:text-red-300" aria-label="Eliminar" onClick={onEliminar}>
            <Trash2 /> <span className="hidden lg:inline">Eliminar</span>
          </Button>
        ) : null}
        <Button variant="ghost" size="icon-sm" onClick={onLimpiar} aria-label="Quitar la selección" className="ml-1 rounded-full text-white/70 hover:bg-white/15 hover:text-white">
          <X />
        </Button>
      </div>

      <Dialog
        open={!!pendiente}
        onOpenChange={(v) => !v && !bulk.isPending && setPendiente(null)}
        title={`¿Cambiar ${n} contactos?`}
        description={pendiente ? `Vas a ${pendiente.resumen} a todos los contactos que coinciden con los filtros actuales, estén o no en pantalla.` : undefined}
        footer={
          <>
            <Button variant="ghost" onClick={() => setPendiente(null)} disabled={bulk.isPending}>
              Cancelar
            </Button>
            <Button
              variant="primary"
              loading={bulk.isPending}
              onClick={() => pendiente && bulk.mutate({ target: destino, action: pendiente.accion }, { onSuccess: () => setPendiente(null) })}
            >
              Sí, cambiar {n}
            </Button>
          </>
        }
      />
    </>
  );
}

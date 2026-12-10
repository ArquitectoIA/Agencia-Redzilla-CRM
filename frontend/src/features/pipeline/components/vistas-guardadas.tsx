"use client";

import { useState } from "react";
import { Bookmark, BookmarkPlus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover } from "@/components/ui/overlays";
import { Input } from "@/components/ui/primitives";
import { useActiveAccount } from "@/features/auth/store/session.store";
import { useAjusteLocal } from "../hooks/use-ajuste-local";
import { cuantosFiltros, type FiltrosEmbudo } from "../lib/filtros";

interface Vista {
  id: string;
  nombre: string;
  filtros: FiltrosEmbudo;
}

/**
 * «Vistas»: guarda la combinación de filtros que tienes puesta con un nombre («Mis contactos sin IA», «Sin respuesta»…)
 * y la vuelve a poner con un clic. Se guardan en este navegador, por cuenta.
 */
export function VistasGuardadas({ filtros, onAplicar }: { filtros: FiltrosEmbudo; onAplicar: (f: FiltrosEmbudo) => void }) {
  const cuenta = useActiveAccount()?.id ?? "";
  const [texto, guardar] = useAjusteLocal(`redzy.embudo.vistas.${cuenta}`, "[]");
  const [nombre, setNombre] = useState("");
  const vistas: Vista[] = (() => {
    try {
      return JSON.parse(texto) as Vista[];
    } catch {
      return [];
    }
  })();
  const hayFiltros = cuantosFiltros(filtros) > 0;

  function guardarActual() {
    const limpio = nombre.trim();
    if (!limpio || !hayFiltros) return;
    guardar(JSON.stringify([...vistas.filter((v) => v.nombre.toLowerCase() !== limpio.toLowerCase()), { id: limpio.toLowerCase(), nombre: limpio, filtros: { ...filtros, search: "" } }]));
    setNombre("");
  }

  return (
    <Popover
      align="start"
      label="Vistas guardadas"
      className="w-80 space-y-3"
      trigger={
        <Button variant="secondary" size="sm" className="h-9">
          <Bookmark /> Vistas{vistas.length ? ` (${vistas.length})` : ""}
        </Button>
      }
    >
      <div>
        <p className="mb-1.5 text-[13px] font-bold">Mis vistas</p>
        {vistas.length === 0 ? <p className="text-[12.5px] text-muted">Aún no guardaste ninguna. Pon los filtros que quieras y guárdalos abajo.</p> : null}
        <ul className="space-y-1">
          {vistas.map((v) => (
            <li key={v.id} className="flex items-center gap-1">
              <button type="button" onClick={() => onAplicar(v.filtros)} className="min-w-0 flex-1 cursor-pointer truncate rounded-lg px-2.5 py-1.5 text-left text-[13.5px] font-medium hover:bg-surface-2" title={`Poner los filtros de «${v.nombre}»`}>
                {v.nombre}
                <span className="ml-1.5 text-[11.5px] font-normal text-muted">{cuantosFiltros(v.filtros)} {cuantosFiltros(v.filtros) === 1 ? "filtro" : "filtros"}</span>
              </button>
              <button type="button" onClick={() => guardar(JSON.stringify(vistas.filter((x) => x.id !== v.id)))} aria-label={`Borrar la vista ${v.nombre}`} className="grid size-7 shrink-0 cursor-pointer place-items-center rounded-full text-muted hover:bg-foreground/10 hover:text-danger">
                <X className="size-3.5" />
              </button>
            </li>
          ))}
        </ul>
      </div>
      <div className="border-t border-border pt-3">
        <p className="mb-1.5 text-[13px] font-bold">Guardar lo que tengo puesto</p>
        {hayFiltros ? (
          <div className="flex gap-2">
            <Input value={nombre} onChange={(e) => setNombre(e.target.value)} onKeyDown={(e) => e.key === "Enter" && guardarActual()} placeholder="Nombre de la vista" aria-label="Nombre de la vista" maxLength={40} className="h-9" />
            <Button size="sm" variant="primary" className="h-9" disabled={!nombre.trim()} onClick={guardarActual}>
              <BookmarkPlus /> Guardar
            </Button>
          </div>
        ) : (
          <p className="text-[12.5px] text-muted">Primero pon algún filtro (asesor, canal, etiqueta, fechas…).</p>
        )}
      </div>
    </Popover>
  );
}

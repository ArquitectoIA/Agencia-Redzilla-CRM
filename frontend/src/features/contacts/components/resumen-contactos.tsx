"use client";

import { Download, RefreshCw, Upload } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Parte de arriba de Contactos: tres franjas del mismo tamaño, a colores planos y sin contorno.
 * «Importar» en rojo de marca, «Automática» en gris y «Exportar» en negro (cuántos contactos baja se ve en su ventana).
 * Solo las ve quien gestiona el equipo.
 */
export function ResumenContactos({ onImportar, onAutomatica, onExportar }: { onImportar: () => void; onAutomatica: () => void; onExportar: () => void }) {
  return (
    <section aria-label="Importar y exportar contactos" className="grid grid-cols-3 gap-2 sm:gap-3">
      <Franja titulo="Importar" detalle="Excel o CSV" icono={<Upload />} onClick={onImportar} className="bg-brand text-white hover:brightness-95" detalleClase="text-white/80" />
      <Franja titulo="Automática" detalle="Google Sheets o enlace" icono={<RefreshCw />} onClick={onAutomatica} className="bg-zinc-200 text-zinc-900 hover:bg-zinc-300" detalleClase="text-zinc-600" />
      <Franja titulo="Exportar" detalle="Descargar en Excel" icono={<Download />} onClick={onExportar} className="bg-sidebar text-white hover:bg-zinc-800" detalleClase="text-white/65" />
    </section>
  );
}

function Franja({ titulo, detalle, icono, onClick, className, detalleClase }: { titulo: string; detalle: string; icono: React.ReactNode; onClick: () => void; className: string; detalleClase: string }) {
  return (
    <button type="button" onClick={onClick} aria-label={titulo} title={detalle} className={cn("flex h-[68px] flex-col items-center justify-center gap-0.5 rounded-2xl px-2 text-center shadow-card transition sm:flex-row sm:gap-3 sm:px-5 sm:text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand [&_svg]:size-[21px]", className)}>
      <span className="grid size-6 shrink-0 place-items-center sm:size-9">{icono}</span>
      <span className="min-w-0">
        <span className="block truncate font-display text-[16.5px] leading-tight font-bold">{titulo}</span>
        <span className={cn("hidden truncate text-[13px] sm:block", detalleClase)}>{detalle}</span>
      </span>
    </button>
  );
}

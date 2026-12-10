"use client";

import { useState } from "react";
import { Check, Download, FileText, Image as ImagenIcono, Link2, MessageSquareText, Mic, Users, Video } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/overlays";
import { Aviso } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";
import { contactsService } from "../api/contacts.service";
import { EMPTY_FILTERS, EXPORT_BASICOS, EXPORT_GROUPS, EXPORT_MEDIA_OPCIONES, countActiveFilters, type ContactFilters, type ExportColumnKey, type ExportMedia } from "../types";

const TODAS = EXPORT_GROUPS.flatMap((g) => g.columns.map((c) => c.key));

/**
 * Exportar contactos a Excel (.xlsx): la persona elige qué datos lleva el archivo y si
 * se descarga solo lo elegido en la lista o todo lo que coincide con los filtros.
 */
type Props = { open: boolean; onOpenChange: (v: boolean) => void; elegidos: string[]; filtros: Partial<ContactFilters>; /** Cuántos contactos coinciden con los filtros (para decir cuántos se exportan). */ total?: number | null };

const ICONO_MEDIO = { messages: MessageSquareText, images: ImagenIcono, videos: Video, audios: Mic, documents: FileText, links: Link2 } as const;

/** Se monta solo con el diálogo abierto: así cada vez que se abre arranca con «Datos Básicos» marcado. */
export function ExportarDialog(props: Props) {
  return props.open ? <ExportarContenido {...props} /> : null;
}

function ExportarContenido({ open, onOpenChange, elegidos, filtros, total }: Props) {
  const [datos, setDatos] = useState<ExportColumnKey[]>(EXPORT_BASICOS);
  const [medios, setMedios] = useState<ExportMedia>({});
  const conMedios = Object.values(medios).some(Boolean);
  const formato = "xlsx";
  const alcance = elegidos.length > 0 ? "elegidos" : "filtrados";
  const [error, setError] = useState<string | null>(null);
  const [descargando, setDescargando] = useState(false);


  const alternar = (k: ExportColumnKey) => setDatos((prev) => (prev.includes(k) ? prev.filter((x) => x !== k) : [...prev, k]));
  const hayFiltros = !!(filtros.search || countActiveFilters({ ...EMPTY_FILTERS, ...filtros }) > 0);

  async function descargar() {
    setDescargando(true);
    setError(null);
    try {
      const columns = TODAS.filter((k) => datos.includes(k)); // en el orden de la pantalla
      const { blob, filename } = await contactsService.exportar({
        columns,
        format: formato,
        media: conMedios ? medios : undefined,
        ...(alcance === "elegidos" ? { ids: elegidos } : { filters: filtros }),
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename ?? `contactos.${conMedios ? "zip" : formato}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      toast.success("Archivo descargado");
      onOpenChange(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo generar el archivo");
    } finally {
      setDescargando(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => !descargando && onOpenChange(v)}
      title="Exportar Contactos"
      description="Elige qué quieres llevarte de tus clientes."
      className="max-w-2xl"
      footer={
        <>
          <p className="mr-auto text-[12.5px] text-muted">
            Se descarga como <strong className="text-foreground">{conMedios ? "ZIP (.zip)" : "Excel (.xlsx)"}</strong>
            {conMedios ? " con la hoja y una carpeta por contacto" : ""}
          </p>
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={descargando}>
            Cancelar
          </Button>
          <Button variant="primary" onClick={descargar} loading={descargando} disabled={datos.length === 0}>
            <Download /> Descargar
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        {error ? <Aviso>{error}</Aviso> : null}

        {/* Cuántos contactos se exportan: un resumen, no un botón. */}
        <div className="flex items-center gap-4 rounded-xl border border-border bg-surface-2 px-4 py-3" role="status">
          <span className="grid size-11 shrink-0 place-items-center rounded-full bg-brand/10 text-brand">
            <Users className="size-5" />
          </span>
          <div className="min-w-0">
            <p className="text-[15px] font-bold">
              {elegidos.length > 0 ? `${elegidos.length} ${elegidos.length === 1 ? "contacto seleccionado" : "contactos seleccionados"}` : total != null ? `${new Intl.NumberFormat("es-CO").format(total)} ${total === 1 ? "contacto" : "contactos"}` : "Todos los contactos"}
            </p>
            <p className="text-[12.5px] text-muted">
              {elegidos.length > 0 ? "Los que marcaste en la lista." : hayFiltros ? "Todos los que coinciden con los filtros que tienes puestos." : "Toda tu lista de contactos."} Hasta 20.000 por archivo.
            </p>
          </div>
        </div>

        <section aria-labelledby="exp-datos" className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 id="exp-datos" className="text-[14px] font-bold">1. Datos del contacto</h3>
            <div className="flex gap-1 text-[12.5px] font-medium">
              <button type="button" className="cursor-pointer rounded-md px-2 py-1 text-brand hover:bg-brand/10" onClick={() => setDatos(EXPORT_BASICOS)}>Solo lo básico</button>
              <button type="button" className="cursor-pointer rounded-md px-2 py-1 text-brand hover:bg-brand/10" onClick={() => setDatos(TODAS)}>Marcar todo</button>
              <button type="button" className="cursor-pointer rounded-md px-2 py-1 text-muted hover:bg-surface-2" onClick={() => setDatos([])}>Quitar todo</button>
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            {EXPORT_GROUPS.map((grupo) => (
              <fieldset key={grupo.title} className="space-y-1.5">
                <legend className="mb-1 text-[12px] font-semibold tracking-wide text-muted uppercase">{grupo.title || "Datos básicos"}</legend>
                {grupo.columns.map((c) => (
                  <label key={c.key} className="flex cursor-pointer items-center gap-2 text-sm">
                    <input type="checkbox" checked={datos.includes(c.key)} onChange={() => alternar(c.key)} className="size-4 cursor-pointer accent-[var(--color-primary,#e11d2e)]" />
                    {c.label}
                  </label>
                ))}
              </fieldset>
            ))}
          </div>
          {datos.length === 0 ? <p className="text-[12.5px] text-danger">Marca al menos un dato para poder descargar.</p> : null}
        </section>

        <section aria-labelledby="exp-chat" className="space-y-2">
          <div>
            <h3 id="exp-chat" className="text-[14px] font-bold">2. Mensajes y archivos del chat <span className="font-normal text-muted">(opcional)</span></h3>
            <p className="text-[12.5px] text-muted">Marca lo que quieras llevarte de las conversaciones de cada contacto. Puedes elegir varias cosas.</p>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {EXPORT_MEDIA_OPCIONES.map((o) => {
              const Icono = ICONO_MEDIO[o.key];
              const marcado = !!medios[o.key];
              return (
                <label key={o.key} className={cn("relative flex cursor-pointer items-center gap-2.5 rounded-xl border-2 px-3 py-2.5 text-sm font-medium transition", marcado ? "border-brand bg-brand/5 text-brand" : "border-border bg-surface hover:border-foreground/30")}>
                  <input type="checkbox" checked={marcado} onChange={() => setMedios((m) => ({ ...m, [o.key]: !m[o.key] }))} className="peer sr-only" />
                  <Icono className="pointer-events-none size-5 shrink-0" />
                  <span className="flex-1">{o.label}</span>
                  <span className={cn("pointer-events-none grid size-5 shrink-0 place-items-center rounded-full border", marcado ? "border-brand bg-brand text-brand-foreground" : "border-border-input")}>{marcado ? <Check className="size-3.5" /> : null}</span>
                  <span className="pointer-events-none absolute inset-0 rounded-xl peer-focus-visible:ring-2 peer-focus-visible:ring-brand" />
                </label>
              );
            })}
          </div>
          {conMedios ? <p className="text-[12.5px] text-muted">Hasta 300 contactos y unos 250 MB por descarga. Si tienes más, filtra por etiqueta o responsable y descarga por partes.</p> : null}
        </section>
      </div>
    </Dialog>
  );
}

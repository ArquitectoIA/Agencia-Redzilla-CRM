"use client";

import { useState } from "react";
import { Download } from "lucide-react";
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
type Props = { open: boolean; onOpenChange: (v: boolean) => void; elegidos: string[]; filtros: Partial<ContactFilters>; /** Cuántos contactos coinciden con los filtros de la lista (para decir cuántos se exportan). */ cantidad?: number };

const igual = (a: ExportColumnKey[], b: ExportColumnKey[]) => a.length === b.length && b.every((k) => a.includes(k));

/** Botón con aspecto de opción: marcada (borde y fondo de la marca) o sin marcar. */
function Pildora({ activa = true, onClick, children }: { activa?: boolean; onClick?: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-pressed={activa} onClick={onClick} className={cn("rounded-lg border px-3 py-1.5 text-[13px] font-medium transition", activa ? "border-brand/40 bg-brand/5 text-brand" : "border-border bg-surface text-foreground hover:bg-surface-2")}>
      {children}
    </button>
  );
}

/** Se monta solo con el diálogo abierto: así cada vez que se abre arranca con «Datos Básicos» marcado. */
export function ExportarDialog(props: Props) {
  return props.open ? <ExportarContenido {...props} /> : null;
}

function ExportarContenido({ open, onOpenChange, elegidos, filtros, cantidad }: Props) {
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
      description="Selecciona los datos a exportar de tus clientes."
      className="max-w-xl"
      footer={
        <>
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

        <div className="grid gap-4 sm:grid-cols-2">
          {EXPORT_GROUPS.map((grupo) => (
            <fieldset key={grupo.title} className="space-y-1.5">
              <legend className={cn("mb-1 text-[12px] font-semibold tracking-wide text-muted uppercase", !grupo.title && "max-sm:hidden")}>{grupo.title || "Datos básicos"}</legend>
              {grupo.columns.map((c) => (
                <label key={c.key} className="flex cursor-pointer items-center gap-2 text-sm">
                  <input type="checkbox" checked={datos.includes(c.key)} onChange={() => alternar(c.key)} className="size-4 cursor-pointer accent-[var(--color-primary,#e11d2e)]" />
                  {c.label}
                </label>
              ))}
            </fieldset>
          ))}
        </div>
        <fieldset className="space-y-1.5">
          <legend className="mb-1 text-[12px] font-semibold tracking-wide text-muted uppercase">Mensajes y archivos del chat</legend>
          <div className="grid gap-x-4 gap-y-1.5 sm:grid-cols-3">
            {EXPORT_MEDIA_OPCIONES.map((o) => (
              <label key={o.key} className="flex cursor-pointer items-center gap-2 text-sm">
                <input type="checkbox" checked={!!medios[o.key]} onChange={() => setMedios((m) => ({ ...m, [o.key]: !m[o.key] }))} className="size-4 cursor-pointer accent-[var(--color-primary,#e11d2e)]" />
                {o.label}
              </label>
            ))}
          </div>
          {conMedios ? <p className="text-[12.5px] text-muted">Se descarga un archivo .zip con la hoja de datos y una carpeta por contacto con lo que marcaste.</p> : null}
        </fieldset>
        <div className="flex flex-wrap gap-2 text-[13px]">
          <Pildora activa={igual(datos, EXPORT_BASICOS)} onClick={() => setDatos(EXPORT_BASICOS)}>Datos Básicos</Pildora>
          <Pildora activa={igual(datos, TODAS)} onClick={() => setDatos(TODAS)}>Marcar todo</Pildora>
          <Pildora activa={datos.length === 0} onClick={() => setDatos([])}>Quitar todo</Pildora>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <p className="text-[12px] font-semibold tracking-wide text-muted uppercase">Formato</p>
            <div className="flex flex-wrap gap-2" role="group" aria-label="Formato del archivo">
              <Pildora activa>{conMedios ? "ZIP (.zip)" : "Excel (.xlsx)"}</Pildora>
            </div>
          </div>
          <div className="space-y-1.5">
            <p className="text-[12px] font-semibold tracking-wide text-muted uppercase">Contactos</p>
            <div className="flex flex-wrap gap-2" role="group" aria-label="Qué contactos se exportan">
              {elegidos.length > 0 ? (
                <Pildora activa>Seleccionados ({elegidos.length})</Pildora>
              ) : (
                <Pildora activa>{hayFiltros ? (cantidad != null ? `Seleccionados (${new Intl.NumberFormat("es-CO").format(cantidad)})` : "Seleccionados") : "Todos los contactos"}</Pildora>
              )}
            </div>
          </div>
        </div>
        <p className="text-[12.5px] text-muted">Hasta 20.000 contactos por archivo{conMedios ? " (con mensajes y archivos del chat, hasta 300 contactos y unos 250 MB por descarga)" : ""}. Si tienes más, filtra por etiqueta o responsable y descarga por partes.</p>
      </div>
    </Dialog>
  );
}

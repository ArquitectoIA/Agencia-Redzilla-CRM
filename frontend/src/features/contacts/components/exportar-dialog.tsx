"use client";

import { useState } from "react";
import { Download } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/overlays";
import { Aviso, Segmented } from "@/components/ui/primitives";
import { contactsService } from "../api/contacts.service";
import { EXPORT_DEFAULT, EXPORT_GROUPS, type ExportColumnKey } from "../types";

const LLAVE = "redzy.contactos.exportar.datos";
const TODAS = EXPORT_GROUPS.flatMap((g) => g.columns.map((c) => c.key));

/** Los datos que se eligieron la última vez en este equipo, o los de siempre si no hay nada (o si algo guardado ya no existe). */
function datosGuardados(): ExportColumnKey[] {
  try {
    const guardado = JSON.parse(localStorage.getItem(LLAVE) ?? "null") as unknown;
    if (Array.isArray(guardado)) {
      const validos = guardado.filter((k): k is ExportColumnKey => TODAS.includes(k as ExportColumnKey));
      if (validos.length) return validos;
    }
  } catch {
    /* sin datos guardados */
  }
  return EXPORT_DEFAULT;
}

/**
 * Exportar contactos a Excel (.xlsx) o CSV: la persona elige qué datos lleva el archivo (se recuerdan para la próxima vez) y si
 * se descarga solo lo elegido en la lista o todo lo que coincide con los filtros.
 */
type Props = { open: boolean; onOpenChange: (v: boolean) => void; elegidos: string[]; filtros: { search?: string; tagId?: string } };

/** Se monta solo con el diálogo abierto: así cada vez que se abre arranca con lo que se eligió la última vez, sin efectos. */
export function ExportarDialog(props: Props) {
  return props.open ? <ExportarContenido {...props} /> : null;
}

function ExportarContenido({ open, onOpenChange, elegidos, filtros }: Props) {
  const [datos, setDatos] = useState<ExportColumnKey[]>(datosGuardados);
  const [formato, setFormato] = useState<"xlsx" | "csv">("xlsx");
  const [alcance, setAlcance] = useState<"elegidos" | "filtrados">(elegidos.length > 0 ? "elegidos" : "filtrados");
  const [error, setError] = useState<string | null>(null);
  const [descargando, setDescargando] = useState(false);


  const alternar = (k: ExportColumnKey) => setDatos((prev) => (prev.includes(k) ? prev.filter((x) => x !== k) : [...prev, k]));
  const hayFiltros = !!(filtros.search || filtros.tagId);

  async function descargar() {
    setDescargando(true);
    setError(null);
    try {
      const columns = TODAS.filter((k) => datos.includes(k)); // en el orden de la pantalla
      const { blob, filename } = await contactsService.exportar({
        columns,
        format: formato,
        ...(alcance === "elegidos" ? { ids: elegidos } : { search: filtros.search, tagId: filtros.tagId }),
      });
      localStorage.setItem(LLAVE, JSON.stringify(columns));
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename ?? `contactos.${formato}`;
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
      title="Exportar contactos"
      description="Elige qué datos de cada persona quieres en el archivo."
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
              <legend className="mb-1 text-[12px] font-semibold tracking-wide text-muted uppercase">{grupo.title}</legend>
              {grupo.columns.map((c) => (
                <label key={c.key} className="flex cursor-pointer items-center gap-2 text-sm">
                  <input type="checkbox" checked={datos.includes(c.key)} onChange={() => alternar(c.key)} className="size-4 cursor-pointer accent-[var(--color-primary,#e11d2e)]" />
                  {c.label}
                </label>
              ))}
            </fieldset>
          ))}
        </div>
        <div className="flex gap-3 text-[13px]">
          <button type="button" className="text-brand hover:underline" onClick={() => setDatos(TODAS)}>
            Marcar todo
          </button>
          <button type="button" className="text-muted hover:underline" onClick={() => setDatos([])}>
            Quitar todo
          </button>
          <button type="button" className="text-muted hover:underline" onClick={() => setDatos(EXPORT_DEFAULT)}>
            Los de siempre
          </button>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <p className="text-[12px] font-semibold tracking-wide text-muted uppercase">Formato</p>
            <Segmented
              label="Formato del archivo"
              value={formato}
              onChange={setFormato}
              options={[
                { value: "xlsx", label: "Excel (.xlsx)" },
                { value: "csv", label: "CSV" },
              ]}
            />
          </div>
          <div className="space-y-1.5">
            <p className="text-[12px] font-semibold tracking-wide text-muted uppercase">Qué contactos</p>
            <Segmented
              label="Qué contactos se exportan"
              value={alcance}
              onChange={setAlcance}
              options={[
                { value: "filtrados", label: hayFiltros ? "Los filtrados" : "Todos" },
                ...(elegidos.length > 0 ? [{ value: "elegidos" as const, label: `Elegidos (${elegidos.length})` }] : []),
              ]}
            />
          </div>
        </div>
        <p className="text-[12.5px] text-muted">Hasta 20 000 contactos por archivo. Si tienes más, filtra por etiqueta o responsable y descarga por partes.</p>
      </div>
    </Dialog>
  );
}

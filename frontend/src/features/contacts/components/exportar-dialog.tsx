"use client";

import { useEffect, useState } from "react";
import { Check, Download, FileText, Image as ImagenIcono, Link2, MessageSquareText, Mic, Video } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/overlays";
import { Aviso } from "@/components/ui/primitives";
import { Pasos, Seccion } from "./dialogo-partes";
import { ProgresoDescarga, type FaseDescarga } from "./progreso-descarga";
import { cn } from "@/lib/utils";
import { contactsService } from "../api/contacts.service";
import { EMPTY_FILTERS, EXPORT_BASICOS, EXPORT_GROUPS, EXPORT_MEDIA_OPCIONES, countActiveFilters, type AvanceExportacion, type ContactFilters, type ExportColumnKey, type ExportMedia } from "../types";

const TODAS = EXPORT_GROUPS.flatMap((g) => g.columns.map((c) => c.key));
/** ¿Están marcados exactamente estos datos (sin importar el orden)? */
const mismos = (a: ExportColumnKey[], b: ExportColumnKey[]) => a.length === b.length && b.every((k) => a.includes(k));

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
  const [fase, setFase] = useState<FaseDescarga>("preparando");
  const [fraccion, setFraccion] = useState<number | null>(null);
  const [recibido, setRecibido] = useState(0);
  /** Qué contacto y qué archivo va entrando al zip, consultado cada medio segundo mientras el servidor lo arma. */
  const [avance, setAvance] = useState<AvanceExportacion | null>(null);
  const [exportId, setExportId] = useState<string | null>(null);

  useEffect(() => {
    if (!exportId || fase !== "preparando" || !conMedios) return;
    let vivo = true;
    const consultar = () =>
      contactsService
        .avanceExportacion(exportId)
        .then((a) => vivo && a && setAvance(a))
        .catch(() => undefined); // es solo para mirar: si falla, la barra sigue sola
    const t = setInterval(consultar, 500);
    return () => {
      vivo = false;
      clearInterval(t);
    };
  }, [exportId, fase, conMedios]);
  /** Nombre del archivo en curso: el que dará el servidor (misma fecha de Bogotá) y, al llegar, el real. */
  const [archivo, setArchivo] = useState<string>();


  const alternar = (k: ExportColumnKey) => setDatos((prev) => (prev.includes(k) ? prev.filter((x) => x !== k) : [...prev, k]));
  const hayFiltros = !!(filtros.search || countActiveFilters({ ...EMPTY_FILTERS, ...filtros }) > 0);

  async function descargar() {
    setDescargando(true);
    setFase("preparando");
    setFraccion(null);
    setRecibido(0);
    setAvance(null);
    const id = crypto.randomUUID();
    setExportId(id);
    setError(null);
    setArchivo(`contactos-${new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Bogota" }).format(new Date())}.${conMedios ? "zip" : formato}`);
    try {
      const columns = TODAS.filter((k) => datos.includes(k)); // en el orden de la pantalla
      const { blob, filename } = await contactsService.exportar(
        {
          columns,
          format: formato,
          media: conMedios ? medios : undefined,
          exportId: conMedios ? id : undefined,
          ...(alcance === "elegidos" ? { ids: elegidos } : { filters: filtros }),
        },
        (a) => {
          setFase("descargando");
          setFraccion(a.fraccion);
          setRecibido(a.recibido);
        },
      );
      const nombre = filename ?? `contactos.${conMedios ? "zip" : formato}`;
      setArchivo(nombre);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = nombre;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      setFase("listo");
      toast.success("Archivo descargado");
      await new Promise((r) => setTimeout(r, conMedios ? 3200 : 1400)); // un momento para ver el 100 % (y leer cómo abrir el .zip)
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
      brand
      icon={<Download className="size-6" aria-hidden />}
      title="Exportar Contactos"
      description={descargando ? "Estamos generando tu archivo." : "Elige qué quieres llevarte de tus clientes."}
      headerExtra={<Pasos pasos={["Elegir", "Descargar", "Listo"]} actual={fase === "listo" ? 2 : descargando ? 1 : 0} />}
      className="max-w-2xl"
      footer={
        descargando ? null : (
        <>
          <p className="mr-auto self-center pt-1.5 text-[12.5px] text-muted">
            Se descarga como <strong className="text-foreground">{conMedios ? "ZIP (.zip)" : "Excel (.xlsx)"}</strong>
            {conMedios ? " con la hoja, un index.html para verlo ordenado y una carpeta por contacto" : ""}
          </p>
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={descargando}>
            Cancelar
          </Button>
          <Button variant="primary" onClick={descargar} disabled={datos.length === 0}>
            <Download /> Descargar
          </Button>
        </>
        )
      }
    >
      {descargando ? <ProgresoDescarga fase={fase} fraccion={fraccion} pesado={conMedios} archivo={archivo} recibido={recibido} avance={avance} /> : null}
      <div className={cn("space-y-5", descargando && "hidden")}>
        {error ? <Aviso>{error}</Aviso> : null}

        {/* Cuántos contactos se exportan: un resumen, no un botón. */}
        <div className="text-center" role="status">
          <p className="text-[15px] font-bold">
            {elegidos.length > 0 ? `${elegidos.length} ${elegidos.length === 1 ? "Contacto seleccionado" : "Contactos seleccionados"} a Exportar` : total != null ? `${new Intl.NumberFormat("es-CO").format(total)} ${total === 1 ? "Contacto" : "Contactos"} a Exportar` : "Todos los Contactos a Exportar"}
          </p>
          <p className="text-[12.5px] text-muted">
            {elegidos.length > 0 ? "Los que marcaste en la lista." : hayFiltros ? "Todos los que coinciden con los filtros que tienes puestos." : "Toda tu lista de contactos."} Hasta 20.000 por archivo.
          </p>
        </div>

        <Seccion
          titulo="Datos a Exportar"
          accion={
            <div role="group" aria-label="Qué datos llevar" className="flex flex-wrap gap-1.5">
              {[
                { id: "principales", texto: "Datos Principales", on: mismos(datos, EXPORT_BASICOS), poner: () => setDatos(EXPORT_BASICOS) },
                { id: "todo", texto: "Marcar todo", on: mismos(datos, TODAS), poner: () => setDatos(TODAS) },
                { id: "nada", texto: "Quitar todo", on: datos.length === 0, poner: () => setDatos([]) },
              ].map((o) => (
                <button key={o.id} type="button" aria-pressed={o.on} onClick={o.poner} className={cn("cursor-pointer rounded-full border px-3.5 py-1.5 text-[13px] font-semibold transition", o.on ? "border-brand bg-brand text-white shadow-sm" : "border-border bg-surface text-muted hover:border-brand/40 hover:text-foreground")}>
                  {o.texto}
                </button>
              ))}
            </div>
          }
        >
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
        </Seccion>

        <Seccion titulo="Mensajes y archivos del chat (opcional)">
          <div>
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
        </Seccion>
      </div>
    </Dialog>
  );
}

"use client";

import { useRef, useState } from "react";
import { FileText, Film, Image as ImageIcon, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Aviso, Field, Input, Select, Skeleton } from "@/components/ui/primitives";
import { useBiblioteca, useMiniaturaDeBiblioteca, useSubirABiblioteca } from "@/features/inbox/hooks/use-inbox";
import { nombreParaMostrar, type ArchivoDeBiblioteca } from "@/features/inbox/lib/biblioteca";
import { ARCHIVOS, revisarArchivo } from "@/features/inbox/lib/plantilla-borrador";
import { slotLabel } from "@/features/inbox/lib/plantillas";
import type { MessageTemplate } from "@/features/inbox/types";
import { cn } from "@/lib/utils";
import { columnasDelArchivo, NOMBRE_ARCHIVO, notasDeVista, valoresDeVista, type Borrador, type OrigenEditable, type TipoDeOrigen } from "../lib/borrador";
import { VistaMensaje } from "./vista-mensaje";

// «Columna del archivo» no está aquí: solo se ofrece cuando hay un archivo confirmado (ver `COLUMNA`).
const OPCIONES: { valor: TipoDeOrigen; texto: string }[] = [
  { valor: "FIELD:firstName", texto: "Dato del contacto: nombre de pila" },
  { valor: "FIELD:name", texto: "Dato del contacto: nombre completo" },
  { valor: "TEXT", texto: "Texto fijo" },
];

const COLUMNA: { valor: TipoDeOrigen; texto: string } = { valor: "COLUMN", texto: "Columna del archivo" };
const SIN_ORIGEN: OrigenEditable = { tipo: "", reserva: "", texto: "", columna: "" };
const ICONO = { IMAGE: ImageIcon, VIDEO: Film, DOCUMENT: FileText } as const;

function Miniatura({ archivo }: { archivo: ArchivoDeBiblioteca }) {
  const Icono = ICONO[archivo.kind as keyof typeof ICONO] ?? FileText;
  const foto = useMiniaturaDeBiblioteca(archivo.id, archivo.kind === "IMAGE");
  if (archivo.kind === "IMAGE" && foto.data) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={foto.data} alt="" className="size-10 shrink-0 rounded-lg border border-border object-cover" />;
  }
  return (
    <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-lg bg-surface-2 text-muted">
      <Icono className="size-5" />
    </span>
  );
}

/** Elegir de la biblioteca (o subir uno nuevo, que queda guardado en ella) el archivo de la cabecera. Es el mismo para todos. */
function ElegirArchivo({ tipo, elegidoId, onElegir }: { tipo: "IMAGE" | "VIDEO" | "DOCUMENT"; elegidoId: string | null; onElegir: (id: string | null) => void }) {
  const biblioteca = useBiblioteca(true);
  const subir = useSubirABiblioteca();
  const entrada = useRef<HTMLInputElement>(null);
  const [errorDeArchivo, setErrorDeArchivo] = useState<string | null>(null);
  const nombre = NOMBRE_ARCHIVO[tipo];
  const plural = tipo === "IMAGE" ? "imágenes" : tipo === "VIDEO" ? "videos" : "documentos";
  const delTipo = (biblioteca.data ?? []).filter((a) => a.kind === tipo);

  return (
    <div className="space-y-2">
      <p className="text-[13px] font-medium">
        Esta plantilla lleva {tipo === "IMAGE" ? "una" : "un"} {nombre}
      </p>
      <p className="text-[12px] text-muted">Elige uno de tu biblioteca o sube uno nuevo. Es el mismo para todos. {ARCHIVOS[tipo].ayuda}.</p>
      {biblioteca.isPending ? (
        <div role="status" aria-label="Cargando la biblioteca"><Skeleton className="h-14 rounded-xl" /></div>
      ) : biblioteca.error ? (
        <Aviso action={<Button size="sm" variant="secondary" onClick={() => biblioteca.refetch()}>Reintentar</Button>}>No pudimos cargar tu biblioteca.</Aviso>
      ) : delTipo.length ? (
        <div role="group" aria-label="Archivos de la biblioteca" className="grid gap-2">
          {delTipo.map((a) => {
            const activo = a.id === elegidoId;
            return (
              <button
                key={a.id}
                type="button"
                aria-pressed={activo}
                onClick={() => onElegir(a.id)}
                className={cn("flex min-w-0 items-center gap-3 rounded-xl border p-2 text-left transition hover:bg-surface-2/60", activo ? "border-brand bg-brand-soft/40 ring-2 ring-brand/30" : "border-border")}
              >
                <Miniatura archivo={a} />
                <span className="min-w-0 text-[13px] font-medium break-all">{nombreParaMostrar(a)}</span>
              </button>
            );
          })}
        </div>
      ) : (
        <p className="rounded-xl bg-surface-2 px-4 py-4 text-center text-[13px] text-muted">No hay {plural} en tu biblioteca.</p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="secondary" size="sm" loading={subir.isPending} onClick={() => entrada.current?.click()}>
          <Upload /> Subir {tipo === "IMAGE" ? "una" : "un"} {nombre} nuev{tipo === "IMAGE" ? "a" : "o"}
        </Button>
        {elegidoId ? (
          <Button type="button" variant="ghost" size="sm" onClick={() => onElegir(null)}>
            Quitar {tipo === "IMAGE" ? "la" : "el"} {nombre}
          </Button>
        ) : null}
        <input
          ref={entrada}
          type="file"
          aria-label="Subir un archivo nuevo"
          className="sr-only"
          accept={ARCHIVOS[tipo].tipos.join(",")}
          onChange={(e) => {
            const archivo = e.target.files?.[0];
            e.target.value = "";
            if (!archivo) return;
            const problema = revisarArchivo(tipo, archivo);
            setErrorDeArchivo(problema);
            if (problema) return;
            subir.mutate(archivo, { onSuccess: (guardado) => onElegir(guardado.id), onError: (err) => setErrorDeArchivo(err.message) });
          }}
        />
      </div>
      {errorDeArchivo ? (
        <p role="alert" className="text-[12px] text-danger">
          {errorDeArchivo}
        </p>
      ) : null}
    </div>
  );
}

/** Paso 2: de dónde sale cada dato variable y, si la plantilla lo pide, el archivo de la cabecera. */
export function PasoDatos({ plantilla, borrador, onCambio }: { plantilla: MessageTemplate; borrador: Borrador; onCambio: (cambios: Partial<Borrador>) => void }) {
  const { structure } = plantilla;
  const biblioteca = useBiblioteca(!!structure.headerMedia);
  const elegido = biblioteca.data?.find((a) => a.id === borrador.archivoId) ?? null;
  const columnas = columnasDelArchivo(borrador);
  const cambiar = (clave: string, cambios: Partial<OrigenEditable>) => onCambio({ origenes: { ...borrador.origenes, [clave]: { ...(borrador.origenes[clave] ?? SIN_ORIGEN), ...cambios } } });

  return (
    <div className="grid gap-6 md:grid-cols-2 md:items-start">
      <div className="min-w-0 space-y-5">
        {structure.slots.map((slot) => {
          const guardado = borrador.origenes[slot.key] ?? SIN_ORIGEN;
          // Sin archivo confirmado una columna ya no existe: el hueco se ve como «sin elegir».
          const e = guardado.tipo === "COLUMN" && !columnas ? SIN_ORIGEN : guardado;
          const etiqueta = slotLabel(slot);
          return (
            <fieldset key={slot.key} className="min-w-0 space-y-3 rounded-xl border border-border p-3">
              <legend className="px-1 text-[13px] font-semibold">{etiqueta}</legend>
              <Field label="¿De dónde sale?">
                <Select aria-label={`${etiqueta}: de dónde sale`} value={e.tipo} onChange={(ev) => cambiar(slot.key, { tipo: ev.target.value as TipoDeOrigen })}>
                  <option value="">Elige de dónde sale</option>
                  {(columnas ? [...OPCIONES, COLUMNA] : OPCIONES).map((o) => (
                    <option key={o.valor} value={o.valor}>
                      {o.texto}
                    </option>
                  ))}
                </Select>
              </Field>
              {e.tipo === "COLUMN" && columnas ? (
                <>
                  <Field label="Columna del archivo" hint="Cada contacto recibe lo que dice su fila en esa columna.">
                    <Select aria-label={`${etiqueta}: columna del archivo`} value={columnas.includes(e.columna) ? e.columna : ""} onChange={(ev) => cambiar(slot.key, { columna: ev.target.value })}>
                      <option value="">Elige la columna</option>
                      {columnas.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field label="Texto de respaldo (obligatorio)" hint="Se usa en las filas donde esa celda esté vacía. Por ejemplo: «cliente».">
                    <Input aria-label={`${etiqueta}: texto de respaldo`} value={e.reserva} maxLength={200} onChange={(ev) => cambiar(slot.key, { reserva: ev.target.value })} />
                  </Field>
                </>
              ) : null}
              {e.tipo.startsWith("FIELD") ? (
                <Field label="Texto de reserva (obligatorio)" hint="Se usa con quien no tenga ese dato. Por ejemplo: «cliente».">
                  <Input aria-label={`${etiqueta}: texto de reserva`} value={e.reserva} maxLength={200} onChange={(ev) => cambiar(slot.key, { reserva: ev.target.value })} />
                </Field>
              ) : null}
              {e.tipo === "TEXT" ? (
                <Field label="Texto fijo" hint="Es el mismo para todos.">
                  <Input aria-label={`${etiqueta}: texto fijo`} value={e.texto} maxLength={1000} onChange={(ev) => cambiar(slot.key, { texto: ev.target.value })} />
                </Field>
              ) : null}
            </fieldset>
          );
        })}

        {structure.headerMedia && structure.needsMedia ? (
          <ElegirArchivo tipo={structure.headerMedia} elegidoId={borrador.archivoId} onElegir={(id) => onCambio({ archivoId: id })} />
        ) : null}
        {structure.headerMedia && !structure.needsMedia ? (
          <p className="rounded-xl bg-surface-2 px-3 py-2 text-[13px] break-words">
            Esta plantilla ya trae su {NOMBRE_ARCHIVO[structure.headerMedia]} fijo{plantilla.media?.fileName ? `: ${plantilla.media.fileName}` : ""}. Se envía el mismo a todos.
          </p>
        ) : null}
        {!structure.slots.length && !structure.headerMedia ? <p className="text-[13px] text-muted">Esta plantilla no pide datos: sigue al siguiente paso.</p> : null}
      </div>
      <div className="min-w-0 space-y-2">
        <p className="text-[13px] font-medium">Así llegará el mensaje</p>
        <VistaMensaje template={plantilla} valores={valoresDeVista(plantilla, borrador)} notas={notasDeVista(plantilla, borrador)} archivo={elegido} />
      </div>
    </div>
  );
}

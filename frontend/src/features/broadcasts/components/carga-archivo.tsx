"use client";

import { useEffect, useRef, useState } from "react";
import { FileSpreadsheet, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Aviso, Field, Select } from "@/components/ui/primitives";
import { useAlRechazarPermiso } from "../hooks/use-broadcasts";
import { useConfirmarArchivo, useDescartarArchivo, useLeerArchivo } from "../hooks/use-archivo";
import { revisarArchivoDeContactos } from "../lib/archivo";
import { reconciliarOrigenes, type Borrador } from "../lib/borrador";
import { errorDeArchivo } from "../lib/errores";
import { motivoDeRechazo } from "../types";

const entero = (n: number) => new Intl.NumberFormat("es-CO").format(n);

/** Muestra de las primeras filas del archivo; se desplaza dentro de su caja (con teclado también) y nunca ensancha la página. */
function Muestra({ columnas, filas }: { columnas: string[]; filas: string[][] }) {
  return (
    <div tabIndex={0} role="region" aria-label="Muestra del archivo, se desplaza a los lados" className="max-w-full overflow-x-auto rounded-xl border border-border">
      <table aria-label="Muestra del archivo" className="w-max min-w-full text-left text-[12.5px]">
        <thead className="bg-surface-2">
          <tr>
            {columnas.map((c, i) => (
              <th key={`${i}-${c}`} scope="col" className="max-w-56 px-3 py-2 font-semibold break-words">
                <bdi>{c}</bdi>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {filas.map((fila, i) => (
            <tr key={i} className="border-t border-border">
              {columnas.map((_, j) => (
                <td key={j} className="max-w-56 px-3 py-1.5 break-words text-muted">
                  <bdi>{fila[j] ?? ""}</bdi>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * Contactos desde un archivo (.xlsx o .csv): subir, ver títulos y muestra, elegir la columna del teléfono (y la del nombre),
 * confirmar, y ver cuántos entraron y cuántos no, con su motivo. El archivo se suma a los filtros; «todos» va solo.
 */
export function CargaDeArchivo({ borrador, onCambio, onOcupado }: { borrador: Borrador; onCambio: (cambios: Partial<Borrador>) => void; /** Avisa cuando hay una subida o una confirmación en curso: mientras tanto el asistente no deja avanzar ni cambiar. */ onOcupado: (ocupado: boolean) => void }) {
  const leer = useLeerArchivo();
  const confirmar = useConfirmarArchivo();
  const descartar = useDescartarArchivo();
  const alRechazar = useAlRechazarPermiso();
  const entrada = useRef<HTMLInputElement>(null);
  const botonElegir = useRef<HTMLButtonElement>(null);
  const titulo = useRef<HTMLHeadingElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [anuncio, setAnuncio] = useState("");
  /** Qué se enfoca cuando cambia la pantalla de la carga: quien usa teclado no se queda en un botón que desapareció. */
  const foco = useRef<"elegir" | "titulo" | null>(null);
  const { lectura, archivo } = borrador;
  const trabajando = leer.isPending || confirmar.isPending;

  useEffect(() => {
    onOcupado(trabajando);
    return () => onOcupado(false);
  }, [trabajando, onOcupado]);

  useEffect(() => {
    if (foco.current === "elegir" && !lectura && !archivo) botonElegir.current?.focus();
    if (foco.current === "titulo" && (lectura || archivo)) titulo.current?.focus();
    foco.current = null;
  }, [lectura, archivo]);

  const elegido = (f: File | undefined) => {
    // Un solo archivo a la vez: para cambiarlo primero se quita el actual (así se descarta la carga anterior).
    if (!f || lectura || archivo || trabajando) return;
    setError(null);
    const problema = revisarArchivoDeContactos(f);
    if (problema) {
      setAnuncio("");
      return setError(problema);
    }
    setAnuncio("Leyendo el archivo…");
    leer.mutate(f, {
      onSuccess: (l) => {
        const dentro = (c?: string) => (c && l.columns.includes(c) ? c : "");
        foco.current = "titulo";
        setAnuncio(`Archivo leído: ${entero(l.rows)} ${l.rows === 1 ? "fila" : "filas"}. Elige las columnas.`);
        onCambio({ lectura: { ...l, telefono: dentro(l.suggested.phoneColumn), nombre: dentro(l.suggested.nameColumn) } });
      },
      onError: (e) => {
        alRechazar(e);
        setAnuncio("");
        setError(errorDeArchivo(e).texto);
      },
    });
  };

  const quitar = () => {
    setError(null);
    setAnuncio("");
    foco.current = "elegir";
    // Una carga leída y sin confirmar se descarta en el servidor (libera su lugar); si falla se quita igual. Una confirmada no: sus contactos ya existen.
    if (lectura) descartar.mutate(lectura.importId);
    onCambio({ lectura: null, archivo: null, origenes: reconciliarOrigenes(borrador.origenes, null) });
  };

  const confirmarColumnas = () => {
    if (!lectura || !lectura.telefono || confirmar.isPending) return;
    setError(null);
    setAnuncio("Confirmando las columnas…");
    confirmar.mutate(
      { importId: lectura.importId, phoneColumn: lectura.telefono, nameColumn: lectura.nombre || undefined },
      {
        onSuccess: (c) => {
          foco.current = "titulo";
          setAnuncio(`Listo: ${textoAceptados(c.accepted)}, ${textoRechazadas(c.rejectedCount).toLowerCase()}.`);
          onCambio({
            lectura: null,
            archivo: { importId: c.importId, fileName: lectura.fileName, columns: lectura.columns, accepted: c.accepted, rejectedCount: c.rejectedCount, rejected: c.rejected, truncated: c.truncated, phoneColumn: c.phoneColumn, nameColumn: c.nameColumn },
            origenes: reconciliarOrigenes(borrador.origenes, lectura.columns),
          });
        },
        onError: (e) => {
          alRechazar(e);
          const r = errorDeArchivo(e);
          setAnuncio("");
          setError(r.texto);
          // Una carga vencida o que ya no existe no se puede confirmar: se descarta para subir el archivo otra vez.
          if (r.reiniciar) {
            foco.current = "elegir";
            onCambio({ lectura: null });
          }
        },
      },
    );
  };

  const mismaColumna = !!lectura && !!lectura.nombre && lectura.nombre === lectura.telefono;

  return (
    <section aria-label="Contactos desde un archivo" className="space-y-3 rounded-xl border border-border p-3 md:p-4">
      <div className="space-y-1">
        <h3 className="flex items-center gap-2 text-[13px] font-semibold">
          <FileSpreadsheet aria-hidden className="size-4 text-muted" /> Contactos desde un archivo
        </h3>
        {!lectura && !archivo ? (
          <p className="text-[12px] text-muted">Sube un Excel (.xlsx) o un CSV de hasta 5 MB y 5.000 filas. La primera fila debe tener los títulos de las columnas. Se suma a los filtros, sin repetir personas.</p>
        ) : null}
      </div>

      <p role="status" aria-live="polite" className="min-h-4 text-[12.5px] text-muted">
        {anuncio}
      </p>

      {!lectura && !archivo ? (
        <div className="flex flex-wrap items-center gap-2">
          <Button ref={botonElegir} type="button" variant="secondary" loading={leer.isPending} disabled={trabajando} onClick={() => entrada.current?.click()}>
            <Upload /> Elegir archivo
          </Button>
        </div>
      ) : null}
      <input
        ref={entrada}
        type="file"
        aria-label="Elegir archivo de contactos"
        className="sr-only"
        tabIndex={-1}
        accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          elegido(f);
        }}
      />

      {lectura ? (
        <div className="space-y-3">
          <div>
            <h4 ref={titulo} tabIndex={-1} className="text-[13px] font-semibold outline-none">
              Elige las columnas
            </h4>
            <p className="text-[12.5px] break-words text-muted">
              <bdi className="break-all">«{lectura.fileName}»</bdi> · {entero(lectura.rows)} {lectura.rows === 1 ? "fila" : "filas"} · mostramos las primeras {lectura.sample.length}
            </p>
          </div>
          <Muestra columnas={lectura.columns} filas={lectura.sample} />
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Columna del teléfono" hint={lectura.suggested.phoneColumn && lectura.telefono === lectura.suggested.phoneColumn ? "La elegimos porque parece tener teléfonos." : "Elige la que tiene los teléfonos."}>
              <Select aria-label="Columna del teléfono" value={lectura.telefono} onChange={(e) => onCambio({ lectura: { ...lectura, telefono: e.target.value } })}>
                <option value="">Elige la columna</option>
                {lectura.columns.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Columna del nombre (opcional)" hint="Sirve para ponerle nombre a los contactos nuevos.">
              <Select aria-label="Columna del nombre (opcional)" value={lectura.nombre} onChange={(e) => onCambio({ lectura: { ...lectura, nombre: e.target.value } })}>
                <option value="">No usar nombre</option>
                {lectura.columns.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          {mismaColumna ? <p className="text-[13px] text-danger">La columna del nombre y la del teléfono deben ser distintas.</p> : null}
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="primary" loading={confirmar.isPending} disabled={!lectura.telefono || mismaColumna || confirmar.isPending} onClick={confirmarColumnas}>
              Confirmar columnas
            </Button>
            <Button type="button" variant="ghost" disabled={confirmar.isPending} onClick={quitar}>
              Quitar archivo
            </Button>
          </div>
        </div>
      ) : null}

      {archivo ? (
        <div className="space-y-3">
          <div>
            <h4 ref={titulo} tabIndex={-1} className="text-[13px] font-semibold outline-none">
              Archivo cargado
            </h4>
            <p className="text-[12.5px] break-all text-muted">
              «<bdi>{archivo.fileName}</bdi>»
            </p>
            <p className="text-[12.5px] break-words text-muted">
              Teléfono: <bdi>{archivo.phoneColumn}</bdi>
              {archivo.nameColumn ? <> · Nombre: <bdi>{archivo.nameColumn}</bdi></> : null}
            </p>
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            <p data-testid="aceptados" className="rounded-xl bg-surface-2 px-4 py-3 text-[14px] font-semibold tabular">
              {textoAceptados(archivo.accepted)}
            </p>
            <p data-testid="rechazados" className="rounded-xl bg-surface-2 px-4 py-3 text-[14px] font-semibold tabular">
              {textoRechazadas(archivo.rejectedCount)}
            </p>
          </div>
          {archivo.accepted === 0 ? <p className="text-[13px] text-danger">Ninguna fila sirvió. Quita el archivo y sube otro, o usa filtros.</p> : null}
          {archivo.rejected.length ? (
            <div className="space-y-1.5">
              <p className="text-[12.5px] text-muted">Las filas se cuentan sin la fila de títulos: la fila 1 es la primera con datos.</p>
              {archivo.truncated || archivo.rejected.length < archivo.rejectedCount ? (
                <p className="text-[12.5px] font-medium break-words">
                  Solo se muestran las primeras {entero(archivo.rejected.length)} de {entero(archivo.rejectedCount)} filas rechazadas.
                </p>
              ) : null}
              <ul aria-label="Filas rechazadas" tabIndex={0} className="max-h-64 space-y-1 overflow-y-auto rounded-xl border border-border p-2 text-[13px]">
                {archivo.rejected.map((r, i) => (
                  <li key={`${r.row}-${i}`} className="break-words">
                    <span className="font-semibold tabular">Fila {entero(r.row)}:</span> {motivoDeRechazo(r.reason)}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          <Button type="button" variant="ghost" onClick={quitar}>
            Quitar archivo
          </Button>
        </div>
      ) : null}

      {error ? <Aviso>{error}</Aviso> : null}
    </section>
  );
}

const textoAceptados = (n: number) => (n === 0 ? "Ningún contacto aceptado" : `${entero(n)} ${n === 1 ? "contacto aceptado" : "contactos aceptados"}`);
const textoRechazadas = (n: number) => (n === 0 ? "Ninguna fila rechazada" : `${entero(n)} ${n === 1 ? "fila rechazada" : "filas rechazadas"}`);

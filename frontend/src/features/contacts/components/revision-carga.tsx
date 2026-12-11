"use client";

import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, Download, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { contactsService } from "../api/contacts.service";
import { descargarArchivo } from "../descargar-archivo";
import type { ImportCheck, ImportMapping } from "../types";

const entero = (n: number) => new Intl.NumberFormat("es-CO").format(n);
const MOTIVO: Record<ImportCheck["issues"][number]["reason"], string> = { NO_PHONE: "Sin teléfono", INVALID: "Teléfono no válido", DUPLICATE: "Repetido en el archivo" };

/** Celda de CSV entre comillas (por si trae punto y coma o comillas). */
const celda = (v: string | number) => `"${String(v).replaceAll('"', '""')}"`;

function bajarProblemas(r: ImportCheck) {
  const filas = r.issues.map((i) => [i.row, i.name, i.phone, MOTIVO[i.reason]].map(celda).join(";"));
  const csv = `﻿${["Fila", "Nombre", "Teléfono", "Problema"].map(celda).join(";")}\r\n${filas.join("\r\n")}\r\n`;
  descargarArchivo(new Blob([csv], { type: "text/csv;charset=utf-8" }), "filas-con-problemas.csv");
}

/**
 * Revisión del archivo ANTES de importar: cuántos serían nuevos, cuántos ya existen y qué filas traen problemas, con un botón para
 * bajar esas filas y corregirlas. No guarda nada. Se vuelve a calcular al cambiar la columna del teléfono o el nombre.
 */
export function RevisionCarga({ archivo, mapa, country }: { archivo: File; mapa: ImportMapping; country: string }) {
  const { data, isPending, isError, error } = useQuery({
    queryKey: ["contacts-import-check", archivo.name, archivo.size, archivo.lastModified, mapa.phone, mapa.name, country],
    queryFn: () => contactsService.revisarArchivo(archivo, { mapping: mapa, country }),
    staleTime: 60_000,
    retry: false,
  });

  if (isPending) {
    return (
      <p className="flex items-center gap-2 rounded-xl bg-surface-2 px-3 py-2 text-[13px] text-muted">
        <Loader2 className="size-4 animate-spin" aria-hidden /> Revisando el archivo…
      </p>
    );
  }
  if (isError) return <p className="rounded-xl bg-surface-2 px-3 py-2 text-[13px] text-muted">No se pudo revisar el archivo: {error.message}</p>;

  const problemas = data.noPhone + data.invalid + data.duplicates;
  return (
    <div className="space-y-2 rounded-xl border border-border p-3 text-[13px]" aria-live="polite">
      <p className="flex items-center gap-2 font-semibold">
        <CheckCircle2 className="size-4 text-success" aria-hidden />
        De {entero(data.total)} {data.total === 1 ? "fila" : "filas"}: {entero(data.willCreate)} {data.willCreate === 1 ? "contacto nuevo" : "contactos nuevos"} y {entero(data.existing)} que {data.existing === 1 ? "ya existe" : "ya existen"} (conservan su responsable).
      </p>
      {problemas > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-warning/10 px-3 py-2 text-warning">
          <span className="flex items-center gap-2">
            <AlertTriangle className="size-4 shrink-0" aria-hidden />
            <span>
              {entero(problemas)} {problemas === 1 ? "fila no se cargará" : "filas no se cargarán"}:{" "}
              {[data.noPhone ? `${entero(data.noPhone)} sin teléfono` : "", data.invalid ? `${entero(data.invalid)} con teléfono no válido` : "", data.duplicates ? `${entero(data.duplicates)} repetidas` : ""].filter(Boolean).join(", ")}.
            </span>
          </span>
          <Button size="sm" variant="secondary" onClick={() => bajarProblemas(data)}>
            <Download /> Bajar filas con problemas
          </Button>
        </div>
      ) : (
        <p className="text-muted">No encontramos problemas en el archivo.</p>
      )}
      {data.truncated ? <p className="text-[12px] text-muted">El archivo con problemas trae las primeras {entero(data.issues.length)}.</p> : null}
    </div>
  );
}

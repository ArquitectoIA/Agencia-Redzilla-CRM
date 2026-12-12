"use client";

import { useEffect, useState } from "react";
import { Check, Download, File, FileArchive, FileSpreadsheet, MessageSquareText } from "lucide-react";
import { cn } from "@/lib/utils";
import type { AvanceExportacion } from "../types";

export type FaseDescarga = "preparando" | "descargando" | "listo";

/** Hasta dónde llega la barra mientras el servidor arma el archivo: el resto es para la descarga en sí. */
const TOPE_PREPARANDO = 85;

/**
 * Barra de progreso de una descarga. Mientras el servidor arma el archivo avanza sola, cada vez más despacio (no se sabe cuánto
 * falta, pero siempre se ve que algo ocurre); cuando empieza a llegar, sigue el avance real; al terminar marca 100 %.
 * `pesado` (con mensajes y archivos) la hace avanzar más lento y avisa que puede tardar.
 */
/** Tamaño legible: «850 KB», «12,4 MB». */
function tamano(bytes: number) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toLocaleString("es-CO", { maximumFractionDigits: 1, minimumFractionDigits: 1 })} MB`;
}

/** Lo que va pasando mientras se arma el zip, como al copiar una carpeta: lo más nuevo arriba y lo viejo se va apagando. */
function ListaDeArchivos({ avance }: { avance: AvanceExportacion }) {
  return (
    <div className="mt-3 text-left" aria-live="off">
      <p className="mb-1.5 text-center text-[12px] text-muted">
        Contacto <strong className="tabular-nums text-foreground">{Math.min(avance.hechos, avance.total)}</strong> de <span className="tabular-nums">{avance.total}</span>
      </p>
      <ul className="overflow-hidden rounded-xl border border-border bg-surface-2/60 py-1">
        {avance.recientes.slice(0, 5).map((l, i) => (
          <li key={`${l.tipo}|${l.texto}|${l.detalle}`} className="linea-de-avance flex items-center gap-2 px-3 py-[3px] text-[12.5px]" style={{ opacity: Math.max(0.25, 1 - i * 0.2) }}>
            {l.tipo === "chat" ? <MessageSquareText className="size-3.5 shrink-0 text-brand" aria-hidden /> : <File className="size-3.5 shrink-0 text-muted" aria-hidden />}
            <span className={cn("min-w-0 truncate", l.tipo === "chat" ? "font-semibold text-foreground" : "text-foreground/80")}>{l.tipo === "chat" ? `Chat de ${l.texto}` : l.texto}</span>
            <span className="ml-auto shrink-0 truncate pl-2 text-[11.5px] text-muted">{l.detalle}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function ProgresoDescarga({ fase, fraccion, pesado, archivo, recibido, avance }: { fase: FaseDescarga; fraccion: number | null; pesado: boolean; /** Nombre del archivo que se está generando y bajando. */ archivo?: string; /** Bytes que ya llegaron: se ve correr mientras baja. */ recibido?: number; /** Qué contacto y qué archivo va entrando al zip (solo con chats). */ avance?: AvanceExportacion | null }) {
  const [segundos, setSegundos] = useState(0);
  useEffect(() => {
    if (fase !== "preparando") return;
    const t = setInterval(() => setSegundos((s) => s + 0.25), 250);
    return () => clearInterval(t);
  }, [fase]);

  const constante = pesado ? 25 : 3; // segundos en llegar a ~63 % del tramo de preparación
  // Con el avance real (contactos leídos de cuántos), la barra lo sigue; si no hay datos, avanza sola.
  const preparando = avance && avance.total > 0 ? TOPE_PREPARANDO * (avance.hechos / avance.total) : TOPE_PREPARANDO * (1 - Math.exp(-segundos / constante));
  const pct = fase === "listo" ? 100 : fase === "descargando" ? TOPE_PREPARANDO + (100 - TOPE_PREPARANDO - 1) * (fraccion ?? 0.5) : preparando;
  const entero = Math.round(Math.min(pct, 100));
  const titulo = fase === "listo" ? "¡Archivo listo!" : fase === "descargando" ? "Descargando tu archivo…" : "Preparando tu archivo…";
  const detalle =
    fase === "listo"
      ? pesado
        ? "La descarga empezó. Descomprime el .zip y abre index.html: ahí ves todo ordenado."
        : "La descarga empezó. Revisa tu carpeta de descargas."
      : fase === "descargando"
        ? "Ya casi, se está guardando en tu equipo."
        : pesado
          ? "Estamos reuniendo contactos, mensajes y archivos. Puede tardar unos minutos: no cierres esta ventana."
          : "Estamos reuniendo los contactos. Es cuestión de segundos.";

  return (
    <div className="flex flex-col items-center gap-5 px-4 py-8 text-center" role="status" aria-live="polite">
      <span className={cn("grid size-20 place-items-center rounded-full", fase === "listo" ? "bg-success/10" : "bg-brand/10")}>
        <span className={cn("grid size-14 place-items-center rounded-full text-white shadow-pop", fase === "listo" ? "bg-success" : "bg-brand")}>
          {fase === "listo" ? <Check className="size-8" strokeWidth={3} aria-hidden /> : <Download className="size-7 animate-pulse" aria-hidden />}
        </span>
      </span>
      <div>
        <p className="font-display text-xl font-bold">{titulo}</p>
        <p className="mx-auto mt-1 max-w-sm text-sm text-muted">{detalle}</p>
      </div>
      <div className="w-full max-w-md">
        <div className="mb-1.5 flex justify-between text-[12.5px] font-semibold">
          <span className="text-muted">{fase === "preparando" ? "Preparando" : fase === "descargando" ? "Descargando" : "Completado"}</span>
          <span className={cn("tabular-nums", fase === "listo" ? "text-success" : "text-brand")}>{entero} %</span>
        </div>
        <div role="progressbar" aria-label="Avance de la descarga" aria-valuemin={0} aria-valuemax={100} aria-valuenow={entero} className="h-3 overflow-hidden rounded-full bg-surface-2">
          <div className={cn("h-full rounded-full transition-[width] duration-300 ease-out", fase === "listo" ? "bg-success" : "bg-brand barra-viva")} style={{ width: `${entero}%` }} />
        </div>
        {fase === "preparando" && avance && avance.recientes.length ? <ListaDeArchivos avance={avance} /> : null}
        {archivo && !(fase === "preparando" && avance?.recientes.length) ? (
          <div className="mt-3 flex items-center justify-center gap-2 text-[12.5px]" aria-live="polite">
            {pesado ? <FileArchive className="size-4 shrink-0 text-muted" aria-hidden /> : <FileSpreadsheet className="size-4 shrink-0 text-muted" aria-hidden />}
            <span className="text-muted">{fase === "listo" ? "Archivo:" : fase === "descargando" ? "Descargando:" : "Armando:"}</span>
            <strong className="truncate font-semibold text-foreground">{archivo}</strong>
            {/* Los bytes que van llegando cambian sin parar: así se ve que el archivo sí está bajando. */}
            {fase === "descargando" && recibido ? <span className="shrink-0 tabular-nums font-semibold text-brand">{tamano(recibido)}</span> : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}

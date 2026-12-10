"use client";

import { useQuery } from "@tanstack/react-query";
import { Download, Undo2, Upload } from "lucide-react";
import { Dialog } from "@/components/ui/overlays";
import { EmptyState } from "@/components/brand/brand";
import { Skeleton } from "@/components/ui/primitives";
import { useSession } from "@/features/auth/store/session.store";
import { contactsService } from "../api/contacts.service";
import type { Transfer } from "../types";

const entero = (n: number) => new Intl.NumberFormat("es-CO").format(n);
const cuando = (iso: string) => new Intl.DateTimeFormat("es-CO", { dateStyle: "medium", timeStyle: "short" }).format(new Date(iso));

/** Color del ícono de cada tipo de movimiento: cargas en azul, descargas en verde, cargas deshechas (eliminados) en rojo. */
const TONO = { IMPORT: "text-blue-600", EXPORT: "text-emerald-600", UNDO: "text-red-600" } as const;

function linea(t: Transfer): { icono: React.ReactNode; texto: string; detalle: string | null } {
  const quien = t.userName ?? "Alguien del equipo";
  if (t.kind === "EXPORT") return { icono: <Download className="size-4" aria-hidden />, texto: `${quien} descargó ${entero(t.count)} ${t.count === 1 ? "contacto" : "contactos"}`, detalle: t.file };
  if (t.kind === "UNDO") return { icono: <Undo2 className="size-4" aria-hidden />, texto: `${quien} deshizo una carga (${entero(t.count)} ${t.count === 1 ? "eliminado" : "eliminados"})`, detalle: null };
  const partes = [t.created != null ? `${entero(t.created)} nuevos` : "", t.rejected ? `${entero(t.rejected)} sin cargar` : ""].filter(Boolean).join(" · ");
  return { icono: <Upload className="size-4" aria-hidden />, texto: `${quien} importó ${entero(t.count)} ${t.count === 1 ? "contacto" : "contactos"}`, detalle: [t.file, partes].filter(Boolean).join(" · ") || null };
}

/** Historial de las últimas cargas y descargas de contactos: quién, qué y cuándo. Solo quien gestiona el equipo. */
export function HistorialDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const acc = useSession((s) => s.activeAccountId);
  const { data, isPending } = useQuery({ queryKey: ["contacts", acc, "transfers"], queryFn: () => contactsService.historial(), enabled: open && !!acc });

  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="Historial Importación y Exportación" centered className="max-w-xl">
      {isPending ? (
        <div className="space-y-2">
          <Skeleton className="h-12" />
          <Skeleton className="h-12" />
          <Skeleton className="h-12" />
        </div>
      ) : data && data.length > 0 ? (
        <ul className="max-h-[60vh] divide-y divide-border overflow-y-auto rounded-xl border border-border">
          {data.map((t) => {
            const l = linea(t);
            return (
              <li key={t.id} className="flex items-start gap-3 px-4 py-3">
                <span className={`mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg bg-zinc-100 ${TONO[t.kind]}`}>{l.icono}</span>
                <div className="min-w-0 flex-1 text-sm">
                  <p className="text-[13.5px] leading-snug">{l.texto}</p>
                  {l.detalle ? <p className="truncate text-[12.5px] text-muted">{l.detalle}</p> : null}
                </div>
                <time dateTime={t.at} className="shrink-0 pt-0.5 text-[12px] text-muted tabular-nums">
                  {cuando(t.at)}
                </time>
              </li>
            );
          })}
        </ul>
      ) : (
        <EmptyState title="Aún no hay movimientos" description="Cuando importes o exportes contactos, quedará anotado aquí." />
      )}
    </Dialog>
  );
}

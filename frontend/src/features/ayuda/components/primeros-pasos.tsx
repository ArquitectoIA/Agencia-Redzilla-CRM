"use client";

import Link from "next/link";
import { Check } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Card, Skeleton } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";
import type { PasoId } from "../api/ayuda.service";
import { usePrimerosPasos } from "../hooks/use-ayuda";

/** Qué dice y a dónde lleva cada paso. El orden y si está hecho lo manda el servidor. */
const PASOS: Record<PasoId, { titulo: string; detalle: string; boton: string; href: string }> = {
  whatsapp: { titulo: "Conecta tu WhatsApp", detalle: "Para recibir y responder a tus clientes.", boton: "Conectar", href: "/ajustes?tab=canales" },
  ia: { titulo: "Revisa tu IA", detalle: "Mira cómo responde y ajústala a tu negocio.", boton: "Revisar", href: "/agente-ia" },
  equipo: { titulo: "Invita a tu equipo", detalle: "Suma a quienes atienden contigo.", boton: "Invitar", href: "/ajustes?tab=equipo" },
  mensaje: { titulo: "Envía tu primer mensaje", detalle: "Escribe a un cliente desde la Bandeja.", boton: "Escribir", href: "/bandeja" },
  redzy: { titulo: "Conoce a Redzy", detalle: "Descubre qué puede hacer por ti.", boton: "Conocer", href: "/agente-ia" },
};

/** C2 · Lista «Primeros pasos» arriba del Resumen. Cada paso se marca solo; al completarlos, la lista desaparece. */
export function PrimerosPasos() {
  const { data, isLoading } = usePrimerosPasos();
  // Mientras llega la respuesta se reserva el sitio con la forma exacta de la lista (la misma tarjeta, invisible, con un fondo que late encima):
  // al llegar la lista no se mueve nada de la pantalla.
  if (isLoading)
    return (
      <div data-testid="primeros-pasos-cargando" aria-hidden className="relative">
        <div className="invisible">
          <Tarjeta reserva data={{ visible: true, hechos: 0, total: PASO_IDS.length, pasos: PASO_IDS.map((id) => ({ id, hecho: false })) }} />
        </div>
        <Skeleton className="absolute inset-0 rounded-2xl" />
      </div>
    );
  if (!data?.visible) return null;
  return <Tarjeta data={data} />;
}

const PASO_IDS = Object.keys(PASOS) as PasoId[];

/** `reserva`: la misma tarjeta sin identificadores ni rol, solo para guardar el sitio mientras llega la respuesta. */
function Tarjeta({ data, reserva = false }: { data: { visible: boolean; hechos: number; total: number; pasos: { id: PasoId; hecho: boolean }[] }; reserva?: boolean }) {
  const porcentaje = Math.round((data.hechos / data.total) * 100);
  return (
    <Card {...(reserva ? {} : { "data-testid": "primeros-pasos", "aria-labelledby": "primeros-pasos-titulo", role: "region" })} className="overflow-hidden">
      <div className="space-y-2.5 px-4 pt-4 pb-3 md:px-5">
        <div className="flex items-baseline justify-between gap-3">
          <h2 id={reserva ? undefined : "primeros-pasos-titulo"} className="text-[15px] font-semibold text-foreground">
            Primeros pasos
          </h2>
          <span className="text-[13px] font-medium text-foreground tabular" data-testid={reserva ? undefined : "primeros-pasos-avance"}>
            {data.hechos} de {data.total}
          </span>
        </div>
        <div role="progressbar" aria-label="Avance de los primeros pasos" aria-valuemin={0} aria-valuemax={100} aria-valuenow={porcentaje} className="h-2.5 overflow-hidden rounded-full bg-surface-2">
          <div className="h-full rounded-full bg-brand transition-all duration-300" style={{ width: `${porcentaje}%` }} />
        </div>
      </div>
      <ul className="divide-y divide-border border-t border-border">
        {data.pasos.map((p) => {
          const t = PASOS[p.id];
          return (
            <li key={p.id} data-testid={reserva ? undefined : `paso-${p.id}`} data-hecho={reserva ? undefined : p.hecho} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:gap-3 md:px-5">
              <div className="flex min-w-0 flex-1 items-start gap-3">
                <span
                  aria-hidden
                  className={cn("mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full border", p.hecho ? "border-success bg-success text-white" : "border-border bg-surface")}
                >
                  {p.hecho ? <Check className="size-3.5" strokeWidth={3} /> : null}
                </span>
                <div className="min-w-0">
                  <p className={cn("text-[14px] font-medium break-words", p.hecho ? "text-muted line-through" : "text-foreground")}>{t.titulo}</p>
                  <p className="text-[13px] break-words text-muted">{t.detalle}</p>
                </div>
              </div>
              {p.hecho ? (
                <span data-alto="igual-al-boton" className="flex min-h-11 items-center pl-9 text-[13px] font-medium text-success sm:pl-0">Hecho</span>
              ) : (
                <Link href={t.href} className={cn(buttonVariants({ variant: "secondary", size: "md" }), "min-h-11 w-full sm:w-auto sm:min-w-28")} aria-label={`${t.boton}: ${t.titulo}`}>
                  {t.boton}
                </Link>
              )}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

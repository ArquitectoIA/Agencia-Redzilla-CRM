"use client";

import { Check } from "lucide-react";
import { cn } from "@/lib/utils";
import { useContactMutations } from "../hooks/use-contacts";
import { STATUS_LABEL, type Person, type PersonStatus } from "../types";

const ETAPAS: PersonStatus[] = ["NEW", "INTERESTED", "CUSTOMER"];

/** «Lleva 3 días»: cuánto tiempo hace desde `desde`, en palabras. */
export function llevaTiempo(desde: string | Date, ahora = Date.now()): string {
  const min = Math.max(0, Math.floor((ahora - new Date(desde).getTime()) / 60_000));
  if (min < 60) return "menos de una hora";
  const horas = Math.floor(min / 60);
  if (horas < 24) return horas === 1 ? "1 hora" : `${horas} horas`;
  const dias = Math.floor(horas / 24);
  if (dias < 30) return dias === 1 ? "1 día" : `${dias} días`;
  const meses = Math.floor(dias / 30);
  if (meses < 12) return meses === 1 ? "1 mes" : `${meses} meses`;
  const años = Math.floor(meses / 12);
  return años === 1 ? "1 año" : `${años} años`;
}

/**
 * Etapa del cliente: Nuevo → Interesado → Cliente. Las etapas ya recorridas van llenas, la actual resaltada con cuánto tiempo
 * lleva ahí. Un cliente perdido lo dice aparte. Quien puede editar toca una etapa para cambiarla.
 */
export function ProgresoCliente({ person, puedeEditar, ahora }: { person: Person; puedeEditar: boolean; ahora: number }) {
  const m = useContactMutations(person.id);
  const perdido = person.status === "LOST";
  const actual = ETAPAS.indexOf(person.status); // -1 si está perdido
  const desde = person.statusChangedAt ?? person.createdAt;

  return (
    <div className="mt-5 border-t border-border pt-4">
      <ol className="flex items-start" aria-label="Etapa del cliente">
        {ETAPAS.map((e, i) => {
          const hecha = !perdido && i < actual;
          const esActual = !perdido && i === actual;
          return (
            <li key={e} className="relative flex flex-1 flex-col items-center text-center">
              {i > 0 ? <span className={cn("absolute top-3.5 right-1/2 h-0.5 w-full -translate-y-1/2", !perdido && i <= actual ? "bg-brand" : "bg-border")} aria-hidden /> : null}
              <button
                type="button"
                disabled={!puedeEditar || m.update.isPending || e === person.status}
                onClick={() => m.update.mutate({ status: e })}
                aria-current={esActual ? "step" : undefined}
                aria-label={`${STATUS_LABEL[e]}${esActual ? " (etapa actual)" : ""}`}
                className={cn("relative z-10 grid size-7 place-items-center rounded-full border-2 text-[11px] font-bold transition", hecha || esActual ? "border-brand bg-brand text-brand-foreground" : "border-border bg-surface text-muted", esActual && "ring-4 ring-brand/20", puedeEditar && !esActual && "hover:border-brand/60")}
              >
                {hecha ? <Check className="size-3.5" strokeWidth={3} /> : i + 1}
              </button>
              <span className={cn("mt-1.5 text-[12.5px]", esActual ? "font-semibold text-foreground" : "text-muted")}>{STATUS_LABEL[e]}</span>
              {esActual ? <span className="text-[11.5px] text-muted">Lleva {llevaTiempo(desde, ahora)}</span> : null}
            </li>
          );
        })}
      </ol>
      {perdido ? (
        <p className="mt-3 rounded-lg bg-red-500/8 px-3 py-1.5 text-center text-[12.5px] font-medium text-red-600">
          Cliente perdido · hace {llevaTiempo(desde, ahora)}. Toca una etapa para recuperarlo.
        </p>
      ) : null}
    </div>
  );
}

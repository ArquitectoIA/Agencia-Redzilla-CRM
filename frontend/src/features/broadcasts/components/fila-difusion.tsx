"use client";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/primitives";
import { fechaColombia, porcentajeTexto } from "../lib/formato";
import { CANCEL_REASON_LABEL, type Broadcast } from "../types";
import { EstadoDifusion } from "./estado-difusion";

const NUMEROS = [
  { clave: "sent", titulo: "Enviados" },
  { clave: "delivered", titulo: "Entregados" },
  { clave: "read", titulo: "Vistos" },
  { clave: "failed", titulo: "Fallidos" },
  { clave: "replied", titulo: "Respondieron" },
] as const;

const entero = (n: number) => new Intl.NumberFormat("es-CO").format(n);

/** Una difusión: nombre, estado y los números. De los fallidos solo cantidad y porcentaje: no hay detalle por persona. */
export function FilaDifusion({ difusion: b, onCancel }: { difusion: Broadcast; onCancel: (b: Broadcast) => void }) {
  const puedeCancelar = b.status === "SCHEDULED" || b.status === "SENDING";
  const motivo = b.status === "CANCELED" && b.cancelReason ? CANCEL_REASON_LABEL[b.cancelReason] : null;
  return (
    <li>
      <Card className="space-y-3 p-4">
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
          <div className="min-w-0 flex-1 basis-56">
            <p className="font-semibold break-words">{b.name}</p>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1">
              <EstadoDifusion status={b.status} />
              {b.status === "SCHEDULED" && b.scheduledAt ? (
                <span className="text-[13px] text-muted">
                  {fechaColombia(b.scheduledAt)} <span className="whitespace-nowrap">(hora de Colombia)</span>
                </span>
              ) : null}
              {motivo ? (
                <span data-testid="motivo" className="text-[13px] text-muted">
                  {motivo}
                </span>
              ) : null}
            </div>
          </div>
          {puedeCancelar ? (
            <Button variant="secondary" size="sm" onClick={() => onCancel(b)} aria-label={`Cancelar la difusión «${b.name}»`}>
              Cancelar
            </Button>
          ) : null}
        </div>

        {b.status === "SCHEDULED" ? (
          <p className="text-[13px] text-muted">Los números aparecen cuando empiece el envío.</p>
        ) : b.status === "CANCELED" && b.counters.recipients === 0 ? (
          <p className="text-[13px] text-muted">No llegó a enviarse.</p>
        ) : (
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3 lg:grid-cols-6">
            <div data-stat="recipients">
              <dt className="text-[12px] text-muted">Destinatarios</dt>
              <dd className="text-base font-semibold tabular">{entero(b.counters.recipients)}</dd>
            </div>
            {NUMEROS.map((n) => (
              <div key={n.clave} data-stat={n.clave}>
                <dt className="text-[12px] text-muted">{n.titulo}</dt>
                <dd className="flex flex-wrap items-baseline gap-x-1.5">
                  <span className="text-base font-semibold tabular">{entero(b.counters[n.clave])}</span>
                  <span className="text-[12px] text-muted tabular">{porcentajeTexto(b.percentages[n.clave])}</span>
                </dd>
              </div>
            ))}
          </dl>
        )}
      </Card>
    </li>
  );
}

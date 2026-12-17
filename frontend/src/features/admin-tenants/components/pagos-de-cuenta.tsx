"use client";

import { Button } from "@/components/ui/button";
import { Badge, Skeleton } from "@/components/ui/primitives";
import { Dialog } from "@/components/ui/overlays";
import { pesos } from "@/features/shell/planes";
import type { AdminAccount, AdminPayment } from "../api/admin.service";
import { useAccountPayments } from "../hooks/use-admin";
import { fechaCorta } from "./estado-de-cuenta";

const ESTADO_DEL_PAGO: Record<string, { etiqueta: string; tono: "success" | "danger" | "warning" | "neutral" }> = {
  APPROVED: { etiqueta: "Aprobado", tono: "success" },
  REJECTED: { etiqueta: "Rechazado", tono: "danger" },
  MISMATCH: { etiqueta: "Valor distinto", tono: "warning" },
  PENDING: { etiqueta: "Sin terminar", tono: "neutral" },
};

/** Un pago como tarjeta: sirve igual en celular y en computador, sin tabla ancha. */
function Pago({ p }: { p: AdminPayment }) {
  const e = ESTADO_DEL_PAGO[p.status] ?? { etiqueta: p.status, tono: "neutral" as const };
  return (
    <li data-testid="pago-de-cuenta" className="space-y-1 rounded-xl border border-border bg-surface-2/50 p-3 text-[13px]">
      <div className="flex items-center justify-between gap-3">
        <span className="text-base font-semibold tabular">{pesos(p.amountCop)}</span>
        <Badge tone={e.tono}>{e.etiqueta}</Badge>
      </div>
      <p className="text-muted">
        {p.months === 1 ? "1 mes" : `${p.months} meses`} · {p.paidAt ? `pagado el ${fechaCorta(p.paidAt)}` : `iniciado el ${fechaCorta(p.createdAt)}`}
      </p>
      {p.periodStart && p.periodEnd ? (
        <p className="text-muted">
          Cubre del {fechaCorta(p.periodStart)} al {fechaCorta(p.periodEnd)}
        </p>
      ) : null}
      {p.failureReason ? <p className="text-danger break-words">{p.failureReason}</p> : null}
      <p className="text-[12px] break-all text-muted">Referencia {p.reference}</p>
    </li>
  );
}

/** A6 · Historial de pagos de Bold de una empresa. En celular sube desde abajo. */
export function PagosDeCuenta({ cuenta, onClose }: { cuenta: AdminAccount; onClose: () => void }) {
  const { data, isPending, isError } = useAccountPayments(cuenta.id);
  return (
    <Dialog
      open
      onOpenChange={(v) => !v && onClose()}
      title="Pagos"
      description={`Pagos de la suscripción de «${cuenta.name}» con Bold.`}
      className="max-sm:top-auto max-sm:bottom-0 max-sm:left-0 max-sm:max-h-[85dvh] max-sm:w-full max-sm:max-w-none max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-b-none max-sm:pb-[env(safe-area-inset-bottom)]"
    >
      <div className="space-y-3">
        {isPending ? (
          <Skeleton className="h-24" />
        ) : isError ? (
          <p className="text-sm text-danger">No pudimos cargar los pagos. Intenta de nuevo.</p>
        ) : data.items.length === 0 ? (
          <p className="text-sm text-muted">Esta empresa todavía no tiene pagos.</p>
        ) : (
          <ul className="space-y-2" aria-label="Pagos">
            {data.items.map((p) => (
              <Pago key={p.id} p={p} />
            ))}
          </ul>
        )}
        <div className="sticky bottom-0 -mx-6 -mb-4 border-t border-border bg-surface px-6 py-3">
          <Button className="h-11 w-full sm:w-auto" onClick={onClose}>
            Cerrar
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

import { CheckCircle2, History } from "lucide-react";
import type { Channel } from "../api/settings.service";
import { textoDelHistorial } from "../lib/historial";

export function EstadoDelHistorial({ canal }: { canal: Channel }) {
  const h = canal.settings?.history;
  if (canal.settings?.mode !== "COEXISTENCE" || !h) return null;
  const { texto, enCurso, detalle } = textoDelHistorial(h);
  return (
    <div className="mt-1.5 text-[12px] break-words text-muted" data-testid="estado-historial">
      <p className="flex items-start gap-1.5">
        {enCurso ? <History className="mt-0.5 size-3.5 shrink-0" aria-hidden /> : h.estado === "LISTO" ? <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-success" aria-hidden /> : <History className="mt-0.5 size-3.5 shrink-0" aria-hidden />}
        <span>{texto}</span>
      </p>
      {enCurso && h.estado === "EN_CURSO" ? (
        <div role="progressbar" aria-label="Avance del historial" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(h.progreso)} className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-surface-2">
          <div className="h-full rounded-full bg-brand transition-[width]" style={{ width: `${Math.min(100, Math.max(0, h.progreso))}%` }} />
        </div>
      ) : null}
      {detalle ? <p className="mt-1">{detalle}</p> : null}
    </div>
  );
}

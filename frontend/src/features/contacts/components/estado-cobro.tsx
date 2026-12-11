import { cn } from "@/lib/utils";

export type EstadoSemaforo = "rojo" | "amarillo" | "verde";

const ESTADO: Record<EstadoSemaforo, { texto: string; punto: string }> = {
  rojo: { texto: "Falta de pago", punto: "bg-danger" },
  amarillo: { texto: "Próximo a vencer", punto: "bg-amber-500" },
  verde: { texto: "Sin cobros pendientes", punto: "bg-emerald-500" },
};

/** Estado del cobro dicho con palabras y un punto de color (rojo: falta de pago; amarillo: próximo a vencer; verde: sin cobros pendientes). */
export function EstadoCobro({ estado, className }: { estado: EstadoSemaforo; className?: string }) {
  const e = ESTADO[estado];
  return (
    <span role="status" className={cn("inline-flex items-center gap-1.5 font-medium text-foreground", className)}>
      <span className={cn("size-2 rounded-full", e.punto)} aria-hidden />
      {e.texto}
    </span>
  );
}

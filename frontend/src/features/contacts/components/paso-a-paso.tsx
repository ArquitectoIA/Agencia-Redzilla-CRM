import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

export interface Paso {
  id: string;
  nombre: string;
  hecha: boolean;
  actual: boolean;
  /** La línea que llega a este paso va llena. */
  lineaLlena: boolean;
}

/**
 * Las etapas como círculos unidos por una línea. Con ancho (página o panel en computador) cada una lleva su nombre; en angosto
 * (celular) quedan solo los círculos numerados y debajo se escribe la etapa actual. Manda el ancho del contenedor (variante
 * `con-nombres` en globals.css). Cada círculo se ve de 28 px pero se toca en 44 (el botón se sale 8 px por arriba y por abajo sin ocupar alto).
 */
export function PasoAPaso({ etiqueta, pasos, lleva, onElegir, deshabilitado, ocupado, moviendo, animado }: { etiqueta: string; pasos: Paso[]; lleva: string; onElegir: (id: string) => void; deshabilitado: boolean; ocupado: boolean; moviendo?: string; animado?: boolean }) {
  const actual = pasos.find((p) => p.actual);
  return (
    <>
      <ol className="scroll-brand flex flex-wrap items-start gap-y-5 overflow-x-clip pt-2 pb-2 con-nombres:flex-nowrap con-nombres:overflow-x-auto con-nombres:px-1 con-nombres:pt-1.5 con-nombres:pb-1" aria-label={etiqueta}>
        {pasos.map((p, i) => (
          <li key={p.id} className="relative flex min-w-11 flex-1 flex-col items-center text-center con-nombres:min-w-[3.1rem] @md:min-w-[5rem]">
            {i > 0 ? <span className={cn("absolute top-3.5 right-1/2 h-0.5 w-full -translate-y-1/2", p.lineaLlena ? cn("bg-brand", animado && "linea-llena") : "bg-border")} style={animado && p.lineaLlena ? { animationDelay: `${(i - 1) * 160}ms` } : undefined} aria-hidden /> : null}
            <button
              type="button"
              disabled={deshabilitado || ocupado || p.actual}
              onClick={() => onElegir(p.id)}
              aria-current={p.actual ? "step" : undefined}
              // En el panel angosto del computador no hay nombres: se ven al pasar el mouse.
              title={p.nombre}
              aria-label={`${p.nombre}${p.actual ? " (etapa actual)" : ""}`}
              className={cn("group relative z-10 -my-2 grid size-11 place-items-center", !deshabilitado && !p.actual && "cursor-pointer")}
            >
              <span className={cn("grid size-7 place-items-center rounded-full border-2 text-[11px] font-bold transition", p.hecha || p.actual ? "border-brand bg-brand text-brand-foreground" : "border-border bg-surface text-muted", p.actual && cn("ring-4 ring-brand/20", animado && "etapa-late"), !deshabilitado && !p.actual && "group-hover:border-brand/60", moviendo === p.id && "animate-pulse border-brand")}>
                {p.hecha ? <Check className="size-3.5" strokeWidth={3} /> : i + 1}
              </span>
            </button>
            <span className={cn("mt-1.5 hidden px-0.5 text-[11.5px] leading-tight break-words con-nombres:block @md:px-1 @md:text-[12.5px]", p.actual ? "font-semibold text-foreground" : "text-muted")}>{p.nombre}</span>
            {p.actual ? <span className="hidden text-[11.5px] text-muted con-nombres:block">Lleva {lleva}</span> : null}
          </li>
        ))}
      </ol>
      {actual ? (
        <p className="mt-1 text-center text-[13px] leading-snug break-words con-nombres:hidden" data-testid="etapa-actual">
          <span className="font-semibold text-foreground">{actual.nombre}</span>
          <span className="text-muted"> · Lleva {lleva}</span>
        </p>
      ) : null}
    </>
  );
}

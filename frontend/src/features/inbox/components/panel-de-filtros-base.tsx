import { cn } from "@/lib/utils";

/** Una fila de filtro: hover suave, y el activo con fondo tenue y una barrita de la marca a la izquierda. */
export const FILA =
  "group relative flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-sm transition-colors before:absolute before:top-1.5 before:bottom-1.5 before:left-0 before:w-[3px] before:rounded-full before:bg-transparent before:transition-colors aria-pressed:bg-brand/10 aria-pressed:font-semibold aria-pressed:text-brand aria-pressed:before:bg-brand font-medium text-foreground hover:bg-surface-2 aria-pressed:hover:bg-brand/10 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand";

/** La cantidad: un número sencillo a la derecha, sin bolita. En «Vencidas» va en rojo y en el filtro activo, en el color de la marca. */
export function Cantidad({ n, peligro, etiqueta }: { n: number; peligro?: boolean; etiqueta?: string }) {
  return (
    <span aria-label={etiqueta} className={cn("ml-auto tabular text-xs font-semibold", peligro ? "text-danger" : "text-muted group-aria-pressed:text-brand")}>
      {n}
    </span>
  );
}

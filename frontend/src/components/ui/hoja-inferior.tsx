"use client";

import { Dialog as DialogPrimitive } from "radix-ui";
import { X } from "lucide-react";
import { useRef, useState, type PointerEvent, type ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Cuántos píxeles hay que arrastrar hacia abajo para que la hoja se cierre al soltar. */
const UMBRAL_CIERRE = 90;

/**
 * Hoja inferior (U4): una ventana que sube desde abajo, a todo el ancho, para ver o editar algo en el celular sin salir de la pantalla.
 * Se cierra con la «X» del tamaño del dedo, deslizándola hacia abajo, con Esc o tocando fuera.
 * El botón principal va en `footer`: queda pegado abajo y visible aunque el contenido se desplace o el teclado esté abierto.
 * Es la hoja común del proyecto; las ventanas que ya suben desde abajo por su cuenta pueden pasarse a ella.
 */
export function HojaInferior({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  className,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  title: string;
  description?: string;
  children: ReactNode;
  footer?: ReactNode;
  className?: string;
}) {
  const [bajada, setBajada] = useState(0);
  const inicio = useRef<number | null>(null);

  function empezar(e: PointerEvent<HTMLDivElement>) {
    inicio.current = e.clientY;
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function arrastrar(e: PointerEvent<HTMLDivElement>) {
    if (inicio.current !== null) setBajada(Math.max(0, e.clientY - inicio.current));
  }
  function soltar() {
    if (inicio.current === null) return;
    const cerrar = bajada > UMBRAL_CIERRE;
    inicio.current = null;
    setBajada(0);
    if (cerrar) onOpenChange(false);
  }

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[2px] data-[state=closed]:animate-fade-out data-[state=open]:animate-fade-in" />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          style={bajada ? { transform: `translateY(${bajada}px)`, transition: "none" } : undefined}
          className={cn(
            "fixed inset-x-0 bottom-0 z-50 mx-auto flex max-h-[90dvh] w-full max-w-xl flex-col rounded-t-2xl border border-b-0 border-border bg-surface shadow-pop outline-none",
            "data-[state=closed]:animate-sheet-down data-[state=open]:animate-sheet-up",
            className,
          )}
        >
          <div className="flex shrink-0 items-start gap-2 px-4 pt-2">
            {/* Zona para deslizar: la rayita y el título. La «X» queda aparte para que tocarla no arrastre. */}
            <div className="min-w-0 flex-1 cursor-grab touch-none select-none" onPointerDown={empezar} onPointerMove={arrastrar} onPointerUp={soltar} onPointerCancel={soltar}>
              <div className="mx-auto mb-2 h-1.5 w-10 rounded-full bg-border" aria-hidden />
              <DialogPrimitive.Title className="font-display flex min-h-9 items-center text-lg font-bold">{title}</DialogPrimitive.Title>
              {description ? <DialogPrimitive.Description className="text-sm text-muted">{description}</DialogPrimitive.Description> : null}
            </div>
            <DialogPrimitive.Close className="mt-3 grid size-11 shrink-0 place-items-center rounded-full text-muted hover:bg-surface-2 hover:text-foreground" aria-label="Cerrar">
              <X className="size-5" />
            </DialogPrimitive.Close>
          </div>
          <div className="scroll-thin min-h-0 flex-1 overscroll-contain overflow-y-auto px-4 py-3">{children}</div>
          {footer ? <div className="shrink-0 border-t border-border bg-surface px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">{footer}</div> : <div className="pb-[env(safe-area-inset-bottom)]" />}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

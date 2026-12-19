"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type TouchEvent } from "react";
import Image from "next/image";
import { Dialog as DialogPrimitive } from "radix-ui";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useCerrarTour } from "../hooks/use-tour";
import { useTour } from "../store/tour.store";
import { anclajeVisible } from "../tour";

/** Por debajo de este ancho (el `md` de Tailwind) no hay barra lateral: los pasos señalan la barra de abajo. */
const ANCHO_COMPUTADOR = 768;
const ANCHO_TARJETA = 340;
const ALTO_TARJETA = 230;
const MARGEN = 12;
/** Lo que hay que deslizar el dedo para contar como «avanzar», «volver» o «saltar». */
const UMBRAL_LATERAL = 50;
const UMBRAL_VERTICAL = 70;

interface Caja {
  top: number;
  left: number;
  width: number;
  height: number;
}

const acotar = (v: number, min: number, max: number) => Math.min(Math.max(v, min), Math.max(min, max));

/** Dónde queda la tarjeta de Redzy en el computador: junto a la zona (a su derecha si es la barra lateral, debajo si es la de arriba). */
function posicionEnComputador(c: Caja): CSSProperties {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  if (c.left + c.width < 320) return { top: acotar(c.top - 8, MARGEN, vh - ALTO_TARJETA - MARGEN), left: c.left + c.width + 16 };
  return { top: acotar(c.top + c.height + 14, MARGEN, vh - ALTO_TARJETA - MARGEN), left: acotar(c.left + c.width - ANCHO_TARJETA, MARGEN, vw - ANCHO_TARJETA - MARGEN) };
}

/**
 * Tour de bienvenida (C4): Redzy señala cada zona con una frase corta. «Saltar» está siempre a la vista; se cierra con
 * Escape y, en el celular, deslizando hacia abajo; se avanza con el botón o deslizando de lado. En el celular la tarjeta sube
 * desde abajo, encima de la barra, y la barra de abajo queda a la vista con la zona resaltada.
 */
export function TourRedzy() {
  const activo = useTour((s) => s.activo);
  const pasos = useTour((s) => s.pasos);
  const indice = useTour((s) => s.indice);
  const siguiente = useTour((s) => s.siguiente);
  const anterior = useTour((s) => s.anterior);
  const cerrarYAnotar = useCerrarTour();
  const [caja, setCaja] = useState<Caja | null>(null);
  const [celular, setCelular] = useState(false);
  const botonRef = useRef<HTMLButtonElement>(null);
  const toque = useRef<{ x: number; y: number } | null>(null);

  const paso = pasos[indice];
  const esUltimo = indice === pasos.length - 1;
  const avanzar = useCallback(() => (esUltimo ? cerrarYAnotar() : siguiente()), [esUltimo, cerrarYAnotar, siguiente]);

  // Mide la zona señalada y la sigue si la pantalla cambia de tamaño o se desplaza.
  useLayoutEffect(() => {
    if (!activo || !paso) return;
    let cuadro = 0;
    const medir = () => {
      setCelular(window.innerWidth < ANCHO_TARJETA + 2 * MARGEN || window.innerWidth < ANCHO_COMPUTADOR);
      const el = anclajeVisible(paso.zona);
      if (!el) return setCaja(null);
      const r = el.getBoundingClientRect();
      setCaja({ top: r.top, left: r.left, width: r.width, height: r.height });
    };
    const programar = () => {
      cancelAnimationFrame(cuadro);
      cuadro = requestAnimationFrame(medir);
    };
    anclajeVisible(paso.zona)?.scrollIntoView({ block: "nearest", inline: "nearest" });
    medir();
    window.addEventListener("resize", programar);
    window.addEventListener("scroll", programar, true);
    return () => {
      cancelAnimationFrame(cuadro);
      window.removeEventListener("resize", programar);
      window.removeEventListener("scroll", programar, true);
    };
  }, [activo, paso]);

  // El foco queda en «Siguiente» en cada paso: Enter avanza sin buscar el botón.
  useEffect(() => {
    if (activo) botonRef.current?.focus();
  }, [activo, indice]);

  if (!activo || !paso) return null;

  const frase = celular && paso.fraseCelular ? paso.fraseCelular : paso.frase;
  const estiloTarjeta: CSSProperties | undefined = !celular && caja ? posicionEnComputador(caja) : undefined;

  const alTocar = (e: TouchEvent) => {
    const t = e.changedTouches[0];
    toque.current = t ? { x: t.clientX, y: t.clientY } : null;
  };
  const alSoltar = (e: TouchEvent) => {
    const t = e.changedTouches[0];
    const inicio = toque.current;
    toque.current = null;
    if (!t || !inicio) return;
    const dx = t.clientX - inicio.x;
    const dy = t.clientY - inicio.y;
    if (Math.abs(dx) >= UMBRAL_LATERAL && Math.abs(dx) > Math.abs(dy)) return dx < 0 ? avanzar() : anterior();
    if (dy >= UMBRAL_VERTICAL && dy > Math.abs(dx)) cerrarYAnotar();
  };

  return (
    <DialogPrimitive.Root open onOpenChange={(abierto) => !abierto && cerrarYAnotar()}>
      <DialogPrimitive.Portal>
        {/* Capa transparente: mientras dura el tour, tocar la pantalla no abre nada por debajo. */}
        <DialogPrimitive.Overlay className="fixed inset-0 z-[68]" />
        {/* La zona señalada queda iluminada y todo lo demás se oscurece. */}
        {caja ? (
          <div
            aria-hidden
            data-testid="tour-zona"
            className="pointer-events-none fixed z-[69] rounded-xl ring-2 ring-white shadow-[0_0_0_9999px_rgba(0,0,0,0.6)] transition-all duration-200"
            style={{ top: caja.top - 4, left: caja.left - 4, width: caja.width + 8, height: caja.height + 8 }}
          />
        ) : (
          <div aria-hidden className="pointer-events-none fixed inset-0 z-[69] bg-black/60" />
        )}
        <DialogPrimitive.Content
          data-testid="tour-tarjeta"
          // No se cierra al tocar fuera ni se roba el foco: el foco va a «Siguiente».
          onPointerDownOutside={(e) => e.preventDefault()}
          onInteractOutside={(e) => e.preventDefault()}
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            botonRef.current?.focus();
          }}
          onTouchStart={alTocar}
          onTouchEnd={alSoltar}
          style={estiloTarjeta}
          className={cn(
            "fixed z-[70] flex flex-col gap-3 border border-border bg-surface p-4 text-foreground shadow-pop outline-none",
            // Celular: sube desde abajo, encima de la barra (que mide 64 px).
            "max-md:inset-x-3 max-md:bottom-[calc(4rem+env(safe-area-inset-bottom)+12px)] max-md:animate-sheet-up max-md:rounded-2xl",
            // Computador: tarjeta junto a la zona; sin zona, centrada abajo.
            "md:w-[340px] md:animate-fade-in md:rounded-2xl",
            !estiloTarjeta && "md:bottom-10 md:left-1/2 md:-translate-x-1/2",
          )}
        >
          <div className="flex items-start gap-3">
            <Image src="/redzy/saluda.webp" alt="" width={48} height={48} className="size-12 shrink-0 object-contain" />
            <div className="min-w-0 flex-1">
              <p className="text-[12px] font-medium text-muted tabular" aria-live="polite">
                Paso {indice + 1} de {pasos.length}
              </p>
              <DialogPrimitive.Title className="font-display text-lg leading-tight font-bold break-words">{paso.titulo}</DialogPrimitive.Title>
            </div>
            <Button variant="ghost" className="-mt-1 -mr-2 h-11 shrink-0 px-3" onClick={cerrarYAnotar}>
              Saltar
            </Button>
          </div>

          <DialogPrimitive.Description className="text-[15px] break-words text-foreground/90">{frase}</DialogPrimitive.Description>

          <div className="flex items-center justify-between gap-3">
            <div className="flex gap-1.5" aria-hidden>
              {pasos.map((p, i) => (
                <span key={p.zona} className={cn("size-2 rounded-full transition-colors", i === indice ? "bg-brand" : "bg-border")} />
              ))}
            </div>
            <div className="flex items-center gap-2">
              {indice > 0 ? (
                <Button variant="secondary" className="h-11 px-3" onClick={anterior} aria-label="Paso anterior">
                  <ChevronLeft className="size-4" /> Atrás
                </Button>
              ) : null}
              <Button ref={botonRef} variant="primary" className="h-11 px-4" onClick={avanzar}>
                {esUltimo ? (
                  "Terminar"
                ) : (
                  <>
                    Siguiente <ChevronRight className="size-4" />
                  </>
                )}
              </Button>
            </div>
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

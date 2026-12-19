"use client";

import Image from "next/image";
import { Dialog as DialogPrimitive } from "radix-ui";
import { CalendarCheck, Compass, Route, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useActiveAccount, useSession } from "@/features/auth/store/session.store";
import { cn } from "@/lib/utils";
import { enlaceDeLlamada } from "../enlaces";
import { useMarcarBienvenidaVista } from "../hooks/use-bienvenida";
import { useNumeroSoporte } from "@/features/shell/hooks/use-numero-soporte";
import { TOUR_DISPONIBLE } from "../tour";
import { useTour } from "../store/tour.store";

/** Botón grande de la bienvenida: 56 px de alto, uno debajo del otro (nunca menos de los 44 px del dedo). */
const GRANDE = "h-14 w-full text-base";

/**
 * Ventana de bienvenida (C1): Redzy saluda por el nombre y ofrece tres caminos. En el celular ocupa toda la pantalla,
 * con Redzy arriba y los botones uno debajo del otro; en el computador es una ventana centrada.
 * Salir de cualquier forma (Cerrar, Escape, tocar fuera) cuenta como «Explorar por mi cuenta».
 * El asesor invitado ve una bienvenida más corta: sin tour ni llamada, que son pasos de configuración.
 */
export function VentanaDeBienvenida({ open, onCerrar }: { open: boolean; onCerrar: () => void }) {
  const nombre = useSession((s) => s.user?.name.trim().split(/\s+/)[0] ?? "");
  const rol = useActiveAccount()?.role;
  const numeroSoporte = useNumeroSoporte();
  const completa = rol === "OWNER" || rol === "ADMIN";
  const iniciarTour = useTour((s) => s.iniciar);
  // El tour arranca cuando la ventana ya se cerró: así Redzy señala las barras sin nada encima.
  const hacerElTour = () => {
    onCerrar();
    requestAnimationFrame(iniciarTour);
  };

  return (
    <DialogPrimitive.Root open={open} onOpenChange={(v) => !v && onCerrar()}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-[60] animate-fade-in bg-black/40 backdrop-blur-[2px]" />
        <DialogPrimitive.Content
          // El foco entra a la ventana, no a la «X»: así no sale un aro sobre el botón de cerrar al abrirse.
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            (e.currentTarget as HTMLElement).focus();
          }}
          tabIndex={-1}
          className={cn(
            "fixed z-[60] flex flex-col overflow-y-auto bg-surface shadow-pop outline-none",
            // Celular: hoja a pantalla completa. Computador: ventana centrada.
            "max-sm:inset-0 max-sm:h-dvh sm:top-1/2 sm:left-1/2 sm:max-h-[90vh] sm:w-[calc(100%-32px)] sm:max-w-md sm:-translate-x-1/2 sm:-translate-y-1/2 sm:animate-dialog-in sm:rounded-2xl sm:border sm:border-border",
          )}
        >
          <DialogPrimitive.Close
            aria-label="Cerrar"
            className="absolute top-3 right-3 grid size-11 shrink-0 cursor-pointer place-items-center rounded-full text-muted transition hover:bg-surface-2 hover:text-foreground"
          >
            <X className="size-5" />
          </DialogPrimitive.Close>

          <div className="flex flex-1 flex-col items-center gap-6 px-6 pt-12 pb-[max(1.5rem,env(safe-area-inset-bottom))] text-center sm:pt-10">
            <Image src="/redzy/saluda.webp" alt="Redzy te saluda" width={176} height={176} priority className="size-36 object-contain sm:size-40" />
            <div className="space-y-2">
              <DialogPrimitive.Title className="font-display text-2xl font-bold break-words">¡Hola, {nombre}!</DialogPrimitive.Title>
              <DialogPrimitive.Description className="text-[15px] text-muted">
                {completa ? "Soy Redzy y te acompaño en tus primeros pasos. ¿Cómo quieres empezar?" : "Soy Redzy, tu asistente. Aquí tienes todo para atender a tus clientes."}
              </DialogPrimitive.Description>
            </div>

            <div className="mt-auto flex w-full flex-col gap-3">
              {completa && TOUR_DISPONIBLE ? (
                <Button variant="primary" className={GRANDE} onClick={hacerElTour}>
                  <Route className="size-5" /> Hacer el tour
                </Button>
              ) : null}
              {completa ? (
                <Button asChild variant="secondary" className={GRANDE}>
                  <a href={enlaceDeLlamada(numeroSoporte)} target="_blank" rel="noopener noreferrer" onClick={onCerrar}>
                    <CalendarCheck className="size-5" /> Agendar llamada gratis
                  </a>
                </Button>
              ) : null}
              <Button variant={completa && TOUR_DISPONIBLE ? "ghost" : "primary"} className={GRANDE} onClick={onCerrar}>
                <Compass className="size-5" /> Explorar por mi cuenta
              </Button>
            </div>
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

/** La del primer ingreso: al cerrarla de cualquier forma se anota que ya se vio y no vuelve a salir. */
export function BienvenidaDePrimerIngreso({ open }: { open: boolean }) {
  const marcarVista = useMarcarBienvenidaVista();
  return <VentanaDeBienvenida open={open} onCerrar={marcarVista} />;
}

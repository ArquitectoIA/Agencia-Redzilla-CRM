"use client";

import { useState, type ReactNode } from "react";
import { MessageCircle, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/overlays";
import { IconoWhatsApp } from "@/features/auth/components/canal-icons";
import { useActiveAccount } from "@/features/auth/store/session.store";
import { Aprende } from "@/features/ayuda/components/aprende";
import { cn } from "@/lib/utils";
import { esPlanDemo } from "../planes";
import { useNumeroSoporte } from "../hooks/use-numero-soporte";
import { enlaceDeAyuda } from "../soporte";

/** En el celular la ventana sube desde abajo, a todo el ancho, con un «Cerrar» del tamaño del dedo. */
const HOJA =
  "max-sm:top-auto max-sm:bottom-0 max-sm:left-0 max-sm:w-full max-sm:max-w-none max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-b-none max-sm:pb-[env(safe-area-inset-bottom)] [&_button[aria-label=Cerrar]]:grid [&_button[aria-label=Cerrar]]:size-11 [&_button[aria-label=Cerrar]]:shrink-0 [&_button[aria-label=Cerrar]]:place-items-center";

/** Verde de WhatsApp con letra oscura: resalta sobre las dos barras y pasa el contraste AA. */
export const VERDE_DE_AYUDA = "bg-[#25D366] text-[#052e16]";

export const IconoDeAyuda = ({ className }: { className?: string }) => <MessageCircle className={cn("size-4", className)} strokeWidth={2.5} aria-hidden />;

/**
 * Botón «Ayuda» y su ventana (C6, módulo M13). El botón vive en la barra de arriba (computador y tableta) y en la de abajo
 * (celular): quien lo pone decide cómo se ve con `className` y `children`.
 */
export function BotonAyuda({ className, children }: { className?: string; children: ReactNode }) {
  const cuenta = useActiveAccount();
  const numeroSoporte = useNumeroSoporte();
  const [abierto, setAbierto] = useState(false);
  const pago = Boolean(cuenta?.plan) && !esPlanDemo(cuenta?.plan);
  const grupo = cuenta?.grupoSoporteUrl?.startsWith("https://chat.whatsapp.com/") ? cuenta.grupoSoporteUrl : null;
  return (
    <>
      <button type="button" aria-label="Ayuda" aria-haspopup="dialog" onClick={() => setAbierto(true)} className={cn("cursor-pointer", className)}>
        {children}
      </button>
      <Dialog open={abierto} onOpenChange={setAbierto} title="Ayuda" description="Escríbenos por WhatsApp. El mensaje ya lleva el nombre de tu cuenta." className={HOJA}>
        <div className="flex flex-col gap-3">
          <Button asChild variant="primary" size="lg">
            <a href={enlaceDeAyuda(cuenta?.name, numeroSoporte)} target="_blank" rel="noopener noreferrer">
              <IconoWhatsApp className="size-4" /> Escribir por WhatsApp
            </a>
          </Button>
          <p className="text-[13px] text-muted">{!pago ? "Al pagar tendrás un grupo de soporte dedicado." : grupo ? "Tu grupo de soporte dedicado ya está listo." : "Tu grupo estará listo pronto."}</p>
          {pago && grupo ? (
            <Button asChild size="lg">
              <a href={grupo} target="_blank" rel="noopener noreferrer">
                <Users /> Abrir mi grupo de soporte
              </a>
            </Button>
          ) : null}
          {/* C5: «Aprende» vive aquí hasta que C1 cree la sección Ayuda; entonces se mueve. */}
          <Aprende />
        </div>
      </Dialog>
    </>
  );
}

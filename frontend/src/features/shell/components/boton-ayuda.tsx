"use client";

import { useState } from "react";
import { Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/overlays";
import { IconoWhatsApp } from "@/features/auth/components/canal-icons";
import { useActiveAccount } from "@/features/auth/store/session.store";
import { esPlanDemo } from "../planes";
import { enlaceDeAyuda } from "../soporte";

/** En el celular la ventana sube desde abajo, a todo el ancho, con un «Cerrar» del tamaño del dedo. */
const HOJA =
  "max-sm:top-auto max-sm:bottom-0 max-sm:left-0 max-sm:w-full max-sm:max-w-none max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-b-none max-sm:pb-[env(safe-area-inset-bottom)] [&_button[aria-label=Cerrar]]:grid [&_button[aria-label=Cerrar]]:size-11 [&_button[aria-label=Cerrar]]:shrink-0 [&_button[aria-label=Cerrar]]:place-items-center";

/**
 * Botón de ayuda fijo en toda la app (C6, módulo M13). Vive fuera del contenido para que siga ahí con la cuenta bloqueada.
 * Su altura la decide `globals.css` (`.boton-ayuda`): encima de la barra del celular y de la barra de escribir.
 */
export function BotonAyuda() {
  const cuenta = useActiveAccount();
  const [abierto, setAbierto] = useState(false);
  const pago = Boolean(cuenta?.plan) && !esPlanDemo(cuenta?.plan);
  const grupo = cuenta?.grupoSoporteUrl?.startsWith("https://chat.whatsapp.com/") ? cuenta.grupoSoporteUrl : null;
  return (
    <>
      <button
        type="button"
        aria-label="Ayuda"
        title="Ayuda"
        aria-haspopup="dialog"
        onClick={() => setAbierto(true)}
        className="boton-ayuda fixed right-3 z-30 grid size-12 cursor-pointer place-items-center rounded-full border border-border bg-surface shadow-pop transition hover:brightness-95 md:right-4"
      >
        <IconoWhatsApp className="size-6" />
      </button>
      <Dialog open={abierto} onOpenChange={setAbierto} title="Ayuda" description="Escríbenos por WhatsApp. El mensaje ya lleva el nombre de tu cuenta." className={HOJA}>
        <div className="flex flex-col gap-3">
          <Button asChild variant="primary" size="lg">
            <a href={enlaceDeAyuda(cuenta?.name)} target="_blank" rel="noopener noreferrer">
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
        </div>
      </Dialog>
    </>
  );
}

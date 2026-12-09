"use client";

import { Bell, BellOff, ListChecks, Settings } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownContent, DropdownItem, DropdownLabel, DropdownMenu, DropdownTrigger } from "@/components/ui/overlays";
import { Tip } from "@/components/ui/primitives";
import { usePushPreferences } from "@/features/push/hooks/use-push-preferences";
import { cn } from "@/lib/utils";

/**
 * Las utilidades del sistema de la Bandeja en un solo botón: silenciar o activar el sonido y los avisos de todos los
 * chats de esta persona (los silencios de cada chat se conservan) y elegir varios chats para actuar sobre todos a la vez.
 * Si la persona no tiene la preferencia de silencio (p. ej. rol observador) no ve esa opción. Cuando todo está silenciado,
 * el botón lo muestra con un punto de aviso para que se note sin abrir el menú.
 */
export function MenuUtilidades({ puedeElegir, seleccionando, onAlternarSeleccion }: { puedeElegir: boolean; seleccionando: boolean; onAlternarSeleccion: () => void }) {
  const { data, change } = usePushPreferences();
  const item = data?.items.find((i) => i.key === "silencio");
  const silenciado = item?.value === "ON";
  if (!item && !puedeElegir) return null;
  return (
    <DropdownMenu>
      <Tip content="Utilidades de la bandeja">
        <DropdownTrigger asChild>
          <Button variant="ghost" size="icon-sm" aria-label="Utilidades de la bandeja" className={cn("relative", (silenciado || seleccionando) && "bg-warning/15 text-[#b45309] dark:text-warning")}>
            <Settings />
            {silenciado ? <span aria-hidden className="absolute top-1 right-1 size-2 rounded-full bg-warning ring-2 ring-surface" /> : null}
          </Button>
        </DropdownTrigger>
      </Tip>
      <DropdownContent align="end" className="min-w-64">
        <DropdownLabel>Utilidades</DropdownLabel>
        {item ? (
          <DropdownItem role="menuitemcheckbox" aria-checked={silenciado} onSelect={() => change({ key: "silencio", value: silenciado ? "OFF" : "ON" })}>
            {silenciado ? <BellOff /> : <Bell />}
            <span className="flex flex-col">
              <span>{silenciado ? "Activar todo" : "Silenciar todo"}</span>
              <span className="text-xs text-muted">{silenciado ? "Todo está silenciado: toca para activar el sonido y los avisos" : "Apaga el sonido y los avisos de todos los chats"}</span>
            </span>
          </DropdownItem>
        ) : null}
        {puedeElegir ? (
          <DropdownItem onSelect={onAlternarSeleccion}>
            <ListChecks />
            <span className="flex flex-col">
              <span>{seleccionando ? "Dejar de elegir" : "Elegir varios chats"}</span>
              <span className="text-xs text-muted">{seleccionando ? "Vuelve a abrir los chats al tocarlos" : "Marca varios para actuar sobre todos a la vez"}</span>
            </span>
          </DropdownItem>
        ) : null}
      </DropdownContent>
    </DropdownMenu>
  );
}

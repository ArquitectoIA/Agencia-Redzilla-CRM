"use client";

import { Bell, BellOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tip } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";
import { usePushPreferences } from "@/features/push/hooks/use-push-preferences";

/**
 * Interruptor general de la Bandeja: «Silenciar todo» apaga el tono y los avisos push de todos los chats de esta persona
 * (los silencios de cada chat se conservan); «Activar todo» los vuelve a encender. Es la preferencia `silencio` de los avisos.
 * Si la persona no tiene esa preferencia (p. ej. rol observador) no se muestra.
 */
export function InterruptorSilencio() {
  const { data, change } = usePushPreferences();
  const item = data?.items.find((i) => i.key === "silencio");
  if (!item) return null;
  const silenciado = item.value === "ON";
  const texto = silenciado ? "Activar todo" : "Silenciar todo";
  return (
    <Tip content={silenciado ? "Todo silenciado: toca para activar el sonido y los avisos" : "Silenciar el sonido y los avisos de todos los chats"}>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={texto}
        aria-pressed={silenciado}
        onClick={() => change({ key: "silencio", value: silenciado ? "OFF" : "ON" })}
        className={cn(silenciado && "bg-warning/15 text-[#b45309] dark:text-warning")}
      >
        {silenciado ? <BellOff /> : <Bell />}
      </Button>
    </Tip>
  );
}

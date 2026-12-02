"use client";

import { BellRing } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge, Card, CardHeader, Skeleton, Switch } from "@/components/ui/primitives";
import { usePushNotifications, type PushStatus } from "../hooks/use-push-notifications";

/** Lo que se le explica a la persona cuando los avisos no se pueden activar (o ya lo están). */
const MESSAGE: Partial<Record<PushStatus, string>> = {
  "needs-install":
    "En iPhone y iPad los avisos solo funcionan con la app instalada (iOS 16.4 o superior). Toca Compartir, elige «Agregar a inicio» y abre Redzy desde el icono nuevo.",
  unsupported: "Este navegador no permite avisos. Prueba con una versión actualizada de Chrome, Edge o Safari.",
  "server-off": "Los avisos todavía no están configurados en el servidor. Pídele a quien administra Redzy que los active.",
  blocked:
    "Bloqueaste los avisos de Redzy en este navegador. Para activarlos, permite las notificaciones de este sitio en la configuración del navegador y recarga la página.",
  off: "Recibe un aviso en este dispositivo cuando te asignen una conversación o se venza una respuesta, aunque Redzy esté cerrado.",
  on: "Este dispositivo recibirá un aviso cuando te asignen una conversación o se venza una respuesta.",
};

export function PushSettingsCard() {
  const { status, busy, enable, disable } = usePushNotifications();
  const canToggle = status === "off" || status === "on";

  return (
    <Card>
      <CardHeader
        title="Avisos en este dispositivo"
        description="Cada dispositivo se activa por separado."
        action={status === "on" ? <Badge tone="success">Activados</Badge> : undefined}
      />
      <div className="space-y-4 p-5">
        {status === "loading" ? (
          <Skeleton className="h-10 w-full" />
        ) : (
          <>
            <p className="text-sm text-muted">{MESSAGE[status]}</p>
            {canToggle ? (
              <div className="flex items-center justify-between gap-4 rounded-xl border border-border p-4">
                <span className="flex items-center gap-2 text-sm font-medium">
                  <BellRing className="size-4 text-brand" />
                  Avisos de conversaciones
                </span>
                {status === "on" ? (
                  <Switch checked onCheckedChange={() => void disable()} disabled={busy} label="Apagar los avisos en este dispositivo" />
                ) : (
                  <Button variant="primary" size="sm" loading={busy} onClick={() => void enable()}>
                    Activar avisos
                  </Button>
                )}
              </div>
            ) : null}
          </>
        )}
      </div>
    </Card>
  );
}

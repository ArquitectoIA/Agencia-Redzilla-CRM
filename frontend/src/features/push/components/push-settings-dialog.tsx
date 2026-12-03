"use client";

import { BellRing } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/overlays";
import { Badge, Select, Skeleton, Switch } from "@/components/ui/primitives";
import { usePushPreferences } from "../hooks/use-push-preferences";
import { usePushNotifications, type PushStatus } from "../hooks/use-push-notifications";

/** Lo que se le explica a la persona cuando los avisos no se pueden activar (o ya lo están). */
const MESSAGE: Partial<Record<PushStatus, string>> = {
  "needs-install":
    "En iPhone y iPad los avisos solo funcionan con la app instalada (iOS 16.4 o superior). Toca Compartir, elige «Agregar a inicio» y abre Redzy desde el icono nuevo.",
  unsupported: "Este navegador no permite avisos. Prueba con una versión actualizada de Chrome, Edge o Safari.",
  "server-off": "Los avisos todavía no están configurados en el servidor. Pídele a quien administra Redzy que los active.",
  blocked:
    "Bloqueaste los avisos de Redzy en este navegador. Para activarlos, permite las notificaciones de este sitio en la configuración del navegador y recarga la página.",
  off: "Recibe avisos en este dispositivo aunque Redzy esté cerrado. Abajo eliges cuáles quieres.",
  on: "Este dispositivo recibirá los avisos que elijas abajo.",
};

/** Qué avisos quiere recibir la persona. Vale para todos sus dispositivos; cada rol ve solo los que puede recibir. */
function PreferencesSection() {
  const { data, isPending, isError, change } = usePushPreferences();
  if (isPending) return <Skeleton className="h-24 w-full" />;
  if (isError || !data) return <p className="text-sm text-muted">No se pudieron cargar tus preferencias. Cierra y vuelve a abrir esta ventana.</p>;
  if (data.items.length === 0) return null;
  return (
    <section aria-labelledby="avisos-que-quiero" className="space-y-2">
      <h3 id="avisos-que-quiero" className="text-sm font-semibold">
        Qué avisos quiero recibir
      </h3>
      <ul className="divide-y divide-border rounded-xl border border-border">
        {data.items.map((item) => {
          const yesNo = item.options.length === 2 && item.options.every((o) => o.value === "ON" || o.value === "OFF");
          return (
            <li key={item.key} className="flex flex-col gap-2 p-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
              <label htmlFor={`pref-${item.key}`} className="text-sm">
                {item.label}
              </label>
              {yesNo ? (
                <Switch checked={item.value === "ON"} onCheckedChange={(on) => change({ key: item.key, value: on ? "ON" : "OFF" })} label={item.label} />
              ) : (
                <Select id={`pref-${item.key}`} value={item.value} onChange={(e) => change({ key: item.key, value: e.target.value })} className="sm:max-w-64">
                  {item.options.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </Select>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Solo se monta con la ventana abierta: así no consulta al servidor mientras nadie la mira. */
function PushSettingsBody() {
  const { status, busy, enable, disable } = usePushNotifications();
  const canToggle = status === "off" || status === "on";

  if (status === "loading") return <Skeleton className="h-10 w-full" />;
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted">{MESSAGE[status]}</p>
      {canToggle ? (
        <div className="flex items-center justify-between gap-4 rounded-xl border border-border p-4">
          <span className="flex items-center gap-2 text-sm font-medium">
            <BellRing className="size-4 text-brand" />
            Avisos de conversaciones
            {status === "on" ? <Badge tone="success">Activados</Badge> : null}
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
      {/* Las opciones solo tienen sentido con los avisos activados en este dispositivo. */}
      {status === "on" ? <PreferencesSection /> : null}
    </div>
  );
}

/** Los avisos son una preferencia de cada persona y de cada dispositivo, no de la cuenta: la ve cualquier rol. */
export function PushSettingsDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="Avisos en este dispositivo" description="Cada dispositivo se activa por separado.">
      {open ? <PushSettingsBody /> : null}
    </Dialog>
  );
}

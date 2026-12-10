"use client";

import { useState, type ReactNode } from "react";
import { Hourglass, Minus, Plus, Timer, UserRoundPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton, Switch } from "@/components/ui/primitives";
import { useAccountSettings, useSettingsMutations } from "@/features/settings/hooks/use-settings";
import type { AccountSettings } from "@/features/settings/api/settings.service";
import { cn } from "@/lib/utils";

/** Un número con «−» y «+», para cambiar un tiempo sin teclear (también se puede escribir). */
function Contador({ valor, min, max, paso, unidad, etiqueta, onChange }: { valor: number; min: number; max: number; paso: number; unidad: string; etiqueta: string; onChange: (n: number) => void }) {
  const poner = (n: number) => onChange(Math.min(max, Math.max(min, Math.round(n))));
  return (
    <div className="flex items-center gap-1.5">
      <Button variant="secondary" size="icon-sm" aria-label={`Menos ${etiqueta}`} disabled={valor <= min} onClick={() => poner(valor - paso)} className="border border-border-input">
        <Minus />
      </Button>
      <input
        type="number"
        inputMode="numeric"
        aria-label={etiqueta}
        min={min}
        max={max}
        value={valor}
        onChange={(e) => poner(Number(e.target.value) || min)}
        className="h-8 w-14 rounded-lg border border-border-input bg-surface text-center text-[14px] font-bold tabular-nums outline-none focus-visible:border-brand focus-visible:ring-2 focus-visible:ring-brand/25 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
      />
      <Button variant="secondary" size="icon-sm" aria-label={`Más ${etiqueta}`} disabled={valor >= max} onClick={() => poner(valor + paso)} className="border border-border-input">
        <Plus />
      </Button>
      <span className="text-[13px] text-muted">{unidad}</span>
    </div>
  );
}

/** Una tarjeta: ícono, qué es en palabras claras, y su control abajo. */
function Tarjeta({ icono, titulo, explicacion, children }: { icono: ReactNode; titulo: string; explicacion: string; children: ReactNode }) {
  return (
    <section aria-label={titulo} className="space-y-2.5 rounded-xl border border-border bg-surface-2/60 p-3">
      <div className="flex items-start gap-2.5">
        <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-full bg-brand-soft text-brand [&_svg]:size-4">
          {icono}
        </span>
        <div className="min-w-0">
          <h4 className="text-[13.5px] leading-tight font-semibold">{titulo}</h4>
          <p className="mt-0.5 text-[12px] leading-snug text-muted">{explicacion}</p>
        </div>
      </div>
      {children}
    </section>
  );
}

const minutos = (n: number) => (n === 1 ? "1 minuto" : `${n} minutos`);
const horas = (n: number) => (n === 1 ? "1 hora" : `${n} horas`);

/** Lo que dice la lista de ajustes bajo el nombre: los plazos de hoy, en corto. */
export function resumenDeTiempos(a: Pick<AccountSettings, "slaEnabled" | "slaNewLeadMinutes" | "slaOngoingMinutes"> | undefined) {
  if (!a) return "Cargando…";
  return a.slaEnabled ? `Nuevos ${a.slaNewLeadMinutes} · En curso ${a.slaOngoingMinutes} min` : "Desactivados";
}

function Formulario({ cuenta }: { cuenta: AccountSettings }) {
  const { updateAccount } = useSettingsMutations();
  const [activo, setActivo] = useState(cuenta.slaEnabled);
  const [nuevos, setNuevos] = useState(cuenta.slaNewLeadMinutes);
  const [encurso, setEncurso] = useState(cuenta.slaOngoingMinutes);
  const [conPlazo, setConPlazo] = useState(cuenta.slaResolutionHours !== null);
  const [resolver, setResolver] = useState(cuenta.slaResolutionHours ?? 48);
  const cambio = activo !== cuenta.slaEnabled || nuevos !== cuenta.slaNewLeadMinutes || encurso !== cuenta.slaOngoingMinutes || (conPlazo ? resolver : null) !== cuenta.slaResolutionHours;

  return (
    <div className="space-y-3">
      <div className={cn("flex items-center gap-3 rounded-xl border-2 px-3 py-2.5 transition", activo ? "border-brand/40 bg-brand-soft/50" : "border-border-input bg-surface-2/60")}>
        <span className="min-w-0 flex-1">
          <span className="block text-[13.5px] font-semibold">{activo ? "Tiempos activados" : "Tiempos desactivados"}</span>
          <span className="block text-[12px] leading-snug text-muted">
            {activo ? (
              <>
                Si un cliente espera más que este tiempo sin respuesta, el chat pasa a <strong className="font-semibold text-foreground">Vencidas</strong> y se le asigna a otro asesor conectado.
              </>
            ) : (
              "No corre ningún reloj: no se reasigna ningún chat y «Vencidas» queda vacía. Tus tiempos se guardan."
            )}
          </span>
        </span>
        <Switch checked={activo} onCheckedChange={setActivo} label="Activar los tiempos de respuesta" />
      </div>

      <div inert={!activo} className={cn("space-y-3 transition-opacity", !activo && "opacity-45")}>
        <Tarjeta icono={<UserRoundPlus />} titulo="Clientes nuevos" explicacion="Quien escribe por primera vez. Conviene responder rápido.">
          <Contador valor={nuevos} min={1} max={240} paso={1} unidad={nuevos === 1 ? "minuto" : "minutos"} etiqueta="minutos para clientes nuevos" onChange={setNuevos} />
        </Tarjeta>

        <Tarjeta icono={<Timer />} titulo="Conversaciones en curso" explicacion="Quien ya venía hablando con el equipo y vuelve a escribir.">
          <Contador valor={encurso} min={1} max={1440} paso={5} unidad={encurso === 1 ? "minuto" : "minutos"} etiqueta="minutos para conversaciones en curso" onChange={setEncurso} />
        </Tarjeta>

        <Tarjeta icono={<Hourglass />} titulo="Plazo para resolver" explicacion="Tiempo máximo desde que se abre un chat hasta archivarlo. Pasado ese tiempo también cuenta como vencido.">
          <div className="flex items-center gap-2" role="group" aria-label="Plazo para resolver">
            {[
              { id: false, texto: "Sin plazo" },
              { id: true, texto: "Con plazo" },
            ].map((o) => (
              <button
                key={String(o.id)}
                type="button"
                aria-pressed={conPlazo === o.id}
                onClick={() => setConPlazo(o.id)}
                className={cn("h-8 cursor-pointer rounded-lg border-2 px-3 text-[13px] font-semibold transition", conPlazo === o.id ? "border-brand bg-brand-soft text-brand" : "border-border-input bg-surface text-muted hover:border-foreground/40")}
              >
                {o.texto}
              </button>
            ))}
          </div>
          {conPlazo ? <Contador valor={resolver} min={1} max={720} paso={6} unidad={resolver === 1 ? "hora" : "horas"} etiqueta="horas para resolver" onChange={setResolver} /> : null}
        </Tarjeta>

        <div className="rounded-lg bg-brand-soft/60 px-3 py-2 text-[12px] leading-snug">
          <span className="font-semibold">Así queda:</span> un cliente nuevo espera hasta {minutos(nuevos)}; uno en curso, {minutos(encurso)}
          {conPlazo ? `; y cada chat debe archivarse en ${horas(resolver)}.` : "; sin plazo para archivar."}
        </div>
      </div>

      <Button
        variant="primary"
        className="w-full"
        disabled={!cambio}
        loading={updateAccount.isPending}
        onClick={() => updateAccount.mutate({ slaEnabled: activo, slaNewLeadMinutes: nuevos, slaOngoingMinutes: encurso, slaResolutionHours: conPlazo ? resolver : null })}
      >
        {cambio ? "Guardar tiempos" : "Tiempos guardados"}
      </Button>
    </div>
  );
}

/** La pantalla «Tiempos de respuesta» del menú Ajustes de la bandeja: los tres plazos que deciden cuándo un chat está «Vencido». */
export function TiemposDeRespuesta() {
  const { data } = useAccountSettings();
  if (!data) return <Skeleton className="h-64 w-full" />;
  // Se rearma si cambian los valores guardados (por ejemplo, al guardar o desde otra pestaña).
  return <Formulario key={`${data.id}-${data.slaEnabled}-${data.slaNewLeadMinutes}-${data.slaOngoingMinutes}-${data.slaResolutionHours}`} cuenta={data} />;
}

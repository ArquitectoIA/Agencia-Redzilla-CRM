"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/overlays";
import { Aviso, Field, Input, Select, Skeleton, Switch } from "@/components/ui/primitives";
import type { AjustesLlamada, Channel, DiaDeLlamada } from "../api/settings.service";
import { useAjustesLlamada, useSettingsMutations } from "../hooks/use-settings";

const DIAS: { dia: DiaDeLlamada; nombre: string }[] = [
  { dia: "MONDAY", nombre: "Lunes" },
  { dia: "TUESDAY", nombre: "Martes" },
  { dia: "WEDNESDAY", nombre: "Miércoles" },
  { dia: "THURSDAY", nombre: "Jueves" },
  { dia: "FRIDAY", nombre: "Viernes" },
  { dia: "SATURDAY", nombre: "Sábado" },
  { dia: "SUNDAY", nombre: "Domingo" },
];

const ZONAS = ["America/Bogota", "America/Mexico_City", "America/Lima", "America/Guayaquil", "America/Caracas", "America/Santiago", "America/Argentina/Buenos_Aires", "America/New_York", "Europe/Madrid"];

/** Meta guarda las horas como «0800»; el campo de hora del navegador usa «08:00». */
const aCampo = (h: string) => `${h.slice(0, 2)}:${h.slice(2)}`;
const aMeta = (h: string) => h.replace(":", "");

interface Fila {
  atiende: boolean;
  abre: string;
  cierra: string;
}
type Borrador = { activo: boolean; zona: string; filas: Record<DiaDeLlamada, Fila> };

function desdeAjustes(a: AjustesLlamada): Borrador {
  const filas = Object.fromEntries(
    DIAS.map(({ dia }) => {
      const d = a.dias.find((x) => x.dia === dia);
      return [dia, d ? { atiende: true, abre: aCampo(d.abre), cierra: aCampo(d.cierra) } : { atiende: false, abre: "08:00", cierra: "18:00" }];
    }),
  ) as Record<DiaDeLlamada, Fila>;
  return { activo: a.activo, zona: a.zonaHoraria, filas };
}

const haciaAjustes = (b: Borrador): AjustesLlamada => ({
  activo: b.activo,
  zonaHoraria: b.zona,
  dias: DIAS.filter(({ dia }) => b.filas[dia].atiende).map(({ dia }) => ({ dia, abre: aMeta(b.filas[dia].abre), cierra: aMeta(b.filas[dia].cierra) })),
});

/** Los problemas que impiden guardar, dichos en palabras de la persona. */
export function problemasDelHorario(b: Borrador): string[] {
  const problemas: string[] = [];
  for (const { dia, nombre } of DIAS) {
    const f = b.filas[dia];
    if (!f.atiende) continue;
    if (!f.abre || !f.cierra) problemas.push(`${nombre}: falta la hora de abrir o de cerrar.`);
    else if (f.abre >= f.cierra) problemas.push(`${nombre}: debe cerrar después de abrir.`);
  }
  if (b.activo && !DIAS.some(({ dia }) => b.filas[dia].atiende)) problemas.push("Elige al menos un día para recibir llamadas.");
  return problemas;
}

/** Horario de llamadas de un número de WhatsApp: quién llama fuera de este horario no hace sonar a nadie (lo decide Meta). */
export function LlamadasHorario({ channel, onClose }: { channel: Channel | null; onClose: () => void }) {
  return (
    <Dialog open={!!channel} onOpenChange={(open) => !open && onClose()} title="Llamadas" description={channel ? `${channel.name}: cuándo puede sonar una llamada de WhatsApp` : undefined}>
      {/* El contenido se desmonta al cerrar: cada vez se lee el horario guardado. */}
      {channel ? <Contenido channel={channel} onClose={onClose} /> : null}
    </Dialog>
  );
}

function Contenido({ channel, onClose }: { channel: Channel; onClose: () => void }) {
  const { data, isLoading, error, refetch } = useAjustesLlamada(channel.id);
  if (isLoading) return <Skeleton className="h-64 w-full" />;
  if (error || !data) return <Aviso action={<Button size="sm" variant="secondary" onClick={() => refetch()}>Reintentar</Button>}>No se pudo leer el horario. {error?.message}</Aviso>;
  return <Formulario channel={channel} inicial={data} onClose={onClose} />;
}

function Formulario({ channel, inicial, onClose }: { channel: Channel; inicial: AjustesLlamada; onClose: () => void }) {
  const { saveCallSettings } = useSettingsMutations();
  const [b, setB] = useState<Borrador>(() => desdeAjustes(inicial));
  const problemas = problemasDelHorario(b);
  const zonas = ZONAS.includes(b.zona) ? ZONAS : [b.zona, ...ZONAS];
  const cambiarFila = (dia: DiaDeLlamada, cambio: Partial<Fila>) => setB((x) => ({ ...x, filas: { ...x.filas, [dia]: { ...x.filas[dia], ...cambio } } }));
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (problemas.length || saveCallSettings.isPending) return;
        saveCallSettings.mutate({ id: channel.id, ajustes: haciaAjustes(b) }, { onSuccess: onClose });
      }}
    >
      <div className="flex items-center justify-between gap-3 rounded-xl bg-surface-2/60 px-3 py-2.5">
        <div className="min-w-0">
          <p className="font-medium">Recibir llamadas</p>
          <p className="text-[12px] text-muted">Quien conteste lo hace desde el CRM, con el micrófono del computador.</p>
        </div>
        <Switch checked={b.activo} onCheckedChange={(v) => setB((x) => ({ ...x, activo: v }))} label="Recibir llamadas" />
      </div>
      <Field label="Zona horaria" hint="Las horas de abajo se cuentan en esta zona.">
        <Select aria-label="Zona horaria" value={b.zona} onChange={(e) => setB((x) => ({ ...x, zona: e.target.value }))}>
          {zonas.map((z) => (
            <option key={z} value={z}>
              {z.replace("_", " ")}
            </option>
          ))}
        </Select>
      </Field>
      <ul className="space-y-2" aria-label="Días y horas">
        {DIAS.map(({ dia, nombre }) => {
          const f = b.filas[dia];
          return (
            <li key={dia} className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
              <span className="w-24 shrink-0">
                <Switch checked={f.atiende} onCheckedChange={(v) => cambiarFila(dia, { atiende: v })} label={`${nombre} atiende`} />
              </span>
              <span className="w-20 text-[13px]">{nombre}</span>
              <Input type="time" aria-label={`${nombre}: abre`} className="w-[8.5rem]" disabled={!f.atiende} value={f.abre} onChange={(e) => cambiarFila(dia, { abre: e.target.value })} />
              <span className="text-[12px] text-muted">a</span>
              <Input type="time" aria-label={`${nombre}: cierra`} className="w-[8.5rem]" disabled={!f.atiende} value={f.cierra} onChange={(e) => cambiarFila(dia, { cierra: e.target.value })} />
            </li>
          );
        })}
      </ul>
      {problemas.length ? (
        <div role="alert" className="space-y-0.5 text-[12px] text-danger">
          {problemas.map((p) => (
            <p key={p}>{p}</p>
          ))}
        </div>
      ) : null}
      <div className="flex justify-end">
        <Button type="submit" variant="primary" loading={saveCallSettings.isPending} disabled={problemas.length > 0}>
          Guardar horario
        </Button>
      </div>
    </form>
  );
}

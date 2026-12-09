"use client";

import { useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import { Popover } from "@/components/ui/overlays";
import { Avatar, Skeleton } from "@/components/ui/primitives";
import { useActiveAccount } from "@/features/auth/store/session.store";
import { cn } from "@/lib/utils";
import { useContactStats } from "../hooks/use-contacts";
import { SOURCE_LABEL, type PersonSource } from "../types";
import { OrigenIcono } from "./origen-icono";

const nf = new Intl.NumberFormat("es-CO");

/**
 * Parte de arriba de Contactos: a la izquierda la empresa con sus números conectados (y si cada uno va por API o en coexistencia);
 * a la derecha tres cifras separadas por una línea fina: contactos, llegados por Meta Ads esta semana y asesores.
 * Las cifras son solo para mirar. El selector «Línea» elige un número (o todos): la lista y las cifras muestran entonces la base de ese número.
 */
export function ResumenContactos({ channelId, onChannel }: { channelId: string; onChannel: (id: string) => void }) {
  const account = useActiveAccount();
  const { data, isPending } = useContactStats(channelId);
  // Las líneas son los canales con número o cuenta (la página web no cuenta); cada una lleva su número: Línea 1, 2…
  const lineas = data?.channels.filter((c) => c.type !== "WEBCHAT") ?? [];

  return (
    <section aria-label="Resumen de contactos" className="flex flex-wrap items-center gap-x-8 gap-y-5 rounded-2xl border border-border bg-surface p-5 shadow-card">
      <div className="flex min-w-0 items-center gap-4 sm:min-w-72 sm:gap-5">
        <Avatar name={account?.name} size={72} className="rounded-2xl sm:hidden" />
        <Avatar name={account?.name} size={84} className="hidden rounded-2xl sm:inline-flex" />
        <div className="min-w-0 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <p className="truncate font-display text-xl font-bold">{account?.name ?? "Tu empresa"}</p>
            {account?.status === "ACTIVE" ? <span className="rounded-full bg-emerald-500/12 px-2 py-0.5 text-[11.5px] font-semibold text-emerald-600">Activa</span> : null}
          </div>
          {isPending ? <Skeleton className="h-6 w-44" /> : null}
          {data && lineas.length === 0 ? <p className="text-[13px] text-muted">Sin canales conectados</p> : null}
          {lineas.length > 0 ? <SelectorLinea lineas={lineas} valor={channelId} onChange={onChannel} /> : null}
        </div>
      </div>

      <div className="flex w-full items-stretch divide-x divide-border/80 border-t border-border pt-4 lg:ml-auto lg:w-auto lg:max-w-2xl lg:flex-1 lg:border-t-0 lg:pt-0">
        <Cifra titulo="Contactos" valor={data?.total} />
        <Cifra titulo="Meta Ads (7 días)" valor={data?.metaAds7} />
        <Cifra titulo="Asesores" valor={data?.advisors} />
      </div>
    </section>
  );
}

function Cifra({ titulo, valor }: { titulo: string; valor: number | undefined }) {
  return (
    <div className="flex-1 px-2 py-1 text-center sm:px-6">
      {valor === undefined ? <Skeleton className="mx-auto h-11 w-16" /> : <span className="block font-display text-4xl leading-none text-brand sm:text-5xl font-bold tabular-nums">{nf.format(valor)}</span>}
      <span className="mt-2 block text-[12px] leading-tight font-medium text-muted sm:text-[13px]">{titulo}</span>
    </div>
  );
}

type Linea = { id: string; type: string; name: string; displayIdentifier: string | null; mode?: string | null };

/** Selector desplegable de líneas conectadas, con el mismo aspecto que los filtros (Embudo, Origen…). */
function SelectorLinea({ lineas, valor, onChange }: { lineas: Linea[]; valor: string; onChange: (id: string) => void }) {
  const [abierto, setAbierto] = useState(false);
  const elegida = lineas.find((l) => l.id === valor);
  const texto = (l: Linea) => l.displayIdentifier ?? l.name;
  const elegir = (id: string) => {
    onChange(id);
    setAbierto(false);
  };
  const fila = (id: string, contenido: React.ReactNode) => (
    <li key={id || "todas"}>
      <button type="button" role="radio" aria-checked={valor === id} onClick={() => elegir(id)} className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-surface-2">
        <span className="flex min-w-0 flex-1 items-center gap-2">{contenido}</span>
        {valor === id ? (
          <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-brand text-white" aria-hidden>
            <Check className="size-3" strokeWidth={3} />
          </span>
        ) : null}
      </button>
    </li>
  );
  return (
    <Popover
      open={abierto}
      onOpenChange={setAbierto}
      label="Línea"
      className="w-72"
      trigger={
        <button type="button" className={cn("inline-flex h-10 max-w-full items-center gap-2 rounded-lg border px-3 text-sm transition", elegida ? "border-brand/40 bg-brand/5 text-foreground hover:bg-surface-2" : "border-border bg-surface text-muted hover:bg-surface-2")}>
          {elegida ? (
            <>
              {elegida.type in SOURCE_LABEL ? <OrigenIcono source={elegida.type as PersonSource} size={18} /> : null}
              <span className="truncate">{texto(elegida)}</span>
            </>
          ) : (
            <span>Línea: todas</span>
          )}
          <ChevronDown className="size-3.5 shrink-0 opacity-60" aria-hidden />
        </button>
      }
    >
      <ul role="radiogroup" aria-label="Línea" className="max-h-64 space-y-0.5 overflow-y-auto">
        {fila("", <span>Todas las líneas</span>)}
        {lineas.map((l) =>
          fila(
            l.id,
            <>
              {l.type in SOURCE_LABEL ? <OrigenIcono source={l.type as PersonSource} size={18} /> : null}
              <span className="truncate">{texto(l)}</span>
              {l.mode ? <span className={cn("shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-semibold uppercase", l.mode === "API" ? "bg-sky-500/12 text-sky-600" : "bg-violet-500/12 text-violet-600")}>{l.mode === "API" ? "API" : "Coexistencia"}</span> : null}
            </>,
          ),
        )}
      </ul>
    </Popover>
  );
}

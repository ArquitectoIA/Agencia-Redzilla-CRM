"use client";

import { ListFilter, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover } from "@/components/ui/overlays";
import { Avatar, Field, Input, Select, Switch } from "@/components/ui/primitives";
import { MultiFiltro } from "@/features/contacts/components/multi-filtro";
import { useActiveAccount } from "@/features/auth/store/session.store";
import { useTags } from "@/features/contacts/hooks/use-contacts";
import { useMemberMap, useMembers } from "@/features/team";
import { cuantosFiltros, RANGOS, SIN_FILTROS, type FiltrosEmbudo, type Rango } from "../lib/filtros";

function SelectorDeRango({ value, onChange, vacio, nombre }: { value: Rango | ""; onChange: (v: Rango | "") => void; vacio: string; nombre: string }) {
  return (
    <Select aria-label={nombre} value={value} onChange={(e) => onChange(e.target.value as Rango | "")}>
      <option value="">{vacio}</option>
      {RANGOS.map((r) => (
        <option key={r.value} value={r.value}>
          {r.label}
        </option>
      ))}
    </Select>
  );
}

/** Buscador, asesores (uno o varios) y un panel con las fechas (creación, última interacción, última vez que escribió el cliente). */
export function BarraDeFiltros({ filtros, onCambiar }: { filtros: FiltrosEmbudo; onCambiar: (f: FiltrosEmbudo) => void }) {
  const account = useActiveAccount();
  const { data: team } = useMembers();
  const miembros = useMemberMap();
  const { data: etiquetas } = useTags();
  const esAsesor = account?.role === "ADVISOR";
  const opcionesDeAsesor = (team?.members ?? []).map((m) => ({ value: m.userId, label: m.name, icono: <Avatar name={m.name} src={m.avatarUrl} size={22} /> }));
  const poner = <K extends keyof FiltrosEmbudo>(k: K, v: FiltrosEmbudo[K]) => onCambiar({ ...filtros, [k]: v });
  const activos = cuantosFiltros(filtros);

  // Cada filtro puesto se ve como una pastilla que se quita con la «×».
  const pastillas: { clave: keyof FiltrosEmbudo; texto: string; quitar?: () => void }[] = [];
  for (const id of filtros.asesores) pastillas.push({ clave: "asesores", texto: `Asesor: ${miembros.get(id)?.name ?? "—"}`, quitar: () => poner("asesores", filtros.asesores.filter((x) => x !== id)) });
  if (filtros.tagId) pastillas.push({ clave: "tagId", texto: `Etiqueta: ${etiquetas?.find((t) => t.id === filtros.tagId)?.name ?? "—"}` });
  if (filtros.creada) pastillas.push({ clave: "creada", texto: `Creada: ${RANGOS.find((r) => r.value === filtros.creada)?.label}` });
  if (filtros.interaccion) pastillas.push({ clave: "interaccion", texto: `Última interacción: ${RANGOS.find((r) => r.value === filtros.interaccion)?.label}` });
  if (filtros.escribio) pastillas.push({ clave: "escribio", texto: `Escribió: ${RANGOS.find((r) => r.value === filtros.escribio)?.label}` });
  if (filtros.estancadas) pastillas.push({ clave: "estancadas", texto: "Solo estancadas" });
  if (filtros.favoritos) pastillas.push({ clave: "favoritos", texto: "Solo favoritos" });
  if (filtros.archivados) pastillas.push({ clave: "archivados", texto: "Solo archivados" });

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-0 flex-1 md:w-full md:max-w-xs md:flex-none">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
          <Input id="buscar-embudo" value={filtros.search} onChange={(e) => poner("search", e.target.value)} placeholder="Buscar por nombre u oportunidad" className="h-9 pr-9 pl-9" />
          {filtros.search ? null : <kbd aria-hidden title="Atajo: pulsa / para buscar" className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 rounded border border-border-input bg-surface-2 px-1.5 text-[11px] font-semibold text-muted">/</kbd>}
        </div>
        {!esAsesor ? <MultiFiltro compacto titulo="Asesores" buscable opciones={opcionesDeAsesor} elegidas={filtros.asesores} onChange={(v) => poner("asesores", v)} /> : null}
        <Popover
          align="start"
          label="Más filtros"
          className="w-80 space-y-3"
          trigger={
            <Button variant={activos ? "primary" : "secondary"} size="sm" className="h-9">
              <ListFilter /> Filtros{activos ? ` (${activos})` : ""}
            </Button>
          }
        >
          <Field label="Cuándo se creó">
            <SelectorDeRango value={filtros.creada} onChange={(v) => poner("creada", v)} nombre="Cuándo se creó" vacio="Cualquier fecha" />
          </Field>
          <Field label="Última interacción" hint="El último mensaje del chat, de cualquiera de los dos.">
            <SelectorDeRango value={filtros.interaccion} onChange={(v) => poner("interaccion", v)} nombre="Última interacción" vacio="Cualquier fecha" />
          </Field>
          <Field label="Última vez que escribió el cliente">
            <SelectorDeRango value={filtros.escribio} onChange={(v) => poner("escribio", v)} nombre="Última vez que escribió el cliente" vacio="Cualquier fecha" />
          </Field>
          <Field label="Etiqueta">
            <Select aria-label="Etiqueta" value={filtros.tagId} onChange={(e) => poner("tagId", e.target.value)}>
              <option value="">Todas</option>
              {etiquetas?.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </Select>
          </Field>
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm">Solo mis favoritos</span>
            <Switch checked={filtros.favoritos} onCheckedChange={(v) => poner("favoritos", v)} label="Solo mis favoritos" />
          </div>
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm">Solo los archivados</span>
            <Switch checked={filtros.archivados} onCheckedChange={(v) => poner("archivados", v)} label="Solo los archivados" />
          </div>
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm">Solo las estancadas</span>
            <Switch checked={filtros.estancadas} onCheckedChange={(v) => poner("estancadas", v)} label="Solo las estancadas" />
          </div>
        </Popover>
        {activos || filtros.search ? (
          <Button variant="ghost" size="sm" className="h-9" onClick={() => onCambiar(SIN_FILTROS)}>
            Limpiar
          </Button>
        ) : null}
      </div>
      {pastillas.length ? (
        <div className="flex flex-wrap gap-1.5">
          {pastillas.map((p) => (
            <span key={p.clave + p.texto} className="inline-flex items-center gap-1 rounded-full bg-brand-soft py-0.5 pr-1 pl-2.5 text-[12px] font-medium text-brand">
              {p.texto}
              <button onClick={p.quitar ?? (() => poner(p.clave, (typeof filtros[p.clave] === "boolean" ? false : "") as never))} aria-label={`Quitar ${p.texto}`} className="cursor-pointer rounded-full p-0.5 hover:bg-brand/15">
                <X className="size-3" />
              </button>
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
}

"use client";

import { ListFilter, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover } from "@/components/ui/overlays";
import { Field, Input, Select, Switch } from "@/components/ui/primitives";
import { useActiveAccount } from "@/features/auth/store/session.store";
import { CHANNEL_META } from "@/features/inbox/components/channel-icon";
import { useTags } from "@/features/contacts/hooks/use-contacts";
import { useMemberMap, useMembers } from "@/features/team";
import { cuantosFiltros, RANGOS, SIN_FILTROS, type FiltrosEmbudo, type Rango } from "../lib/filtros";
import type { CanalDelChat } from "../types";

const CANALES = Object.keys(CHANNEL_META) as CanalDelChat[];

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

/** Buscador, responsable, canal y un panel con las fechas (creación, última interacción, última vez que escribió el cliente). */
export function BarraDeFiltros({ filtros, onCambiar }: { filtros: FiltrosEmbudo; onCambiar: (f: FiltrosEmbudo) => void }) {
  const account = useActiveAccount();
  const { data: team } = useMembers();
  const miembros = useMemberMap();
  const { data: etiquetas } = useTags();
  const esAsesor = account?.role === "ADVISOR";
  const poner = <K extends keyof FiltrosEmbudo>(k: K, v: FiltrosEmbudo[K]) => onCambiar({ ...filtros, [k]: v });
  const activos = cuantosFiltros(filtros);

  // Cada filtro puesto se ve como una pastilla que se quita con la «×».
  const pastillas: { clave: keyof FiltrosEmbudo; texto: string }[] = [];
  if (filtros.ownerId) pastillas.push({ clave: "ownerId", texto: `Asesor: ${miembros.get(filtros.ownerId)?.name ?? "—"}` });
  if (filtros.canal) pastillas.push({ clave: "canal", texto: `Canal: ${CHANNEL_META[filtros.canal].label}` });
  if (filtros.tagId) pastillas.push({ clave: "tagId", texto: `Etiqueta: ${etiquetas?.find((t) => t.id === filtros.tagId)?.name ?? "—"}` });
  if (filtros.creada) pastillas.push({ clave: "creada", texto: `Creada: ${RANGOS.find((r) => r.value === filtros.creada)?.label}` });
  if (filtros.interaccion) pastillas.push({ clave: "interaccion", texto: `Última interacción: ${RANGOS.find((r) => r.value === filtros.interaccion)?.label}` });
  if (filtros.escribio) pastillas.push({ clave: "escribio", texto: `Escribió: ${RANGOS.find((r) => r.value === filtros.escribio)?.label}` });
  if (filtros.estancadas) pastillas.push({ clave: "estancadas", texto: "Solo estancadas" });
  if (filtros.favoritos) pastillas.push({ clave: "favoritos", texto: "Solo favoritos" });
  if (filtros.archivados) pastillas.push({ clave: "archivados", texto: "Solo archivados" });
  if (filtros.ia) pastillas.push({ clave: "ia", texto: filtros.ia === "on" ? "Con IA" : "Sin IA" });

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-0 flex-1 md:w-full md:max-w-xs md:flex-none">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
          <Input id="buscar-embudo" value={filtros.search} onChange={(e) => poner("search", e.target.value)} placeholder="Buscar por nombre u oportunidad" className="h-9 pr-9 pl-9" />
          {filtros.search ? null : <kbd aria-hidden title="Atajo: pulsa / para buscar" className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 rounded border border-border-input bg-surface-2 px-1.5 text-[11px] font-semibold text-muted">/</kbd>}
        </div>
        {!esAsesor ? (
          <Select value={filtros.ownerId} onChange={(e) => poner("ownerId", e.target.value)} className="hidden h-9 w-44 md:block" aria-label="Responsable">
            <option value="">Todo el equipo</option>
            {team?.members.map((m) => (
              <option key={m.userId} value={m.userId}>
                {m.name}
              </option>
            ))}
          </Select>
        ) : null}
        <Select value={filtros.canal} onChange={(e) => poner("canal", e.target.value as CanalDelChat | "")} className="hidden h-9 w-48 md:block" aria-label="Canal">
          <option value="">Todos los canales</option>
          {CANALES.map((c) => (
            <option key={c} value={c}>
              {CHANNEL_META[c].label}
            </option>
          ))}
        </Select>
        <Select value={filtros.ia} onChange={(e) => poner("ia", e.target.value as FiltrosEmbudo["ia"])} className="hidden h-9 w-44 md:block" aria-label="Atención de la IA">
          <option value="">Con y sin IA</option>
          <option value="on">Con IA atendiendo</option>
          <option value="off">Sin IA</option>
        </Select>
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
          {/* En el celular los selectores van aquí dentro para que la pantalla quede limpia. */}
          <div className="space-y-3 md:hidden">
            {!esAsesor ? (
              <Field label="Responsable">
                <Select value={filtros.ownerId} onChange={(e) => poner("ownerId", e.target.value)} aria-label="Responsable (celular)">
                  <option value="">Todo el equipo</option>
                  {team?.members.map((m) => (
                    <option key={m.userId} value={m.userId}>
                      {m.name}
                    </option>
                  ))}
                </Select>
              </Field>
            ) : null}
            <Field label="Canal">
              <Select value={filtros.canal} onChange={(e) => poner("canal", e.target.value as CanalDelChat | "")} aria-label="Canal (celular)">
                <option value="">Todos los canales</option>
                {CANALES.map((c) => (
                  <option key={c} value={c}>
                    {CHANNEL_META[c].label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Atención de la IA">
              <Select value={filtros.ia} onChange={(e) => poner("ia", e.target.value as FiltrosEmbudo["ia"])} aria-label="Atención de la IA (celular)">
                <option value="">Con y sin IA</option>
                <option value="on">Con IA atendiendo</option>
                <option value="off">Sin IA</option>
              </Select>
            </Field>
          </div>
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
            <span key={p.clave} className="inline-flex items-center gap-1 rounded-full bg-brand-soft py-0.5 pr-1 pl-2.5 text-[12px] font-medium text-brand">
              {p.texto}
              <button onClick={() => poner(p.clave, (typeof filtros[p.clave] === "boolean" ? false : "") as never)} aria-label={`Quitar ${p.texto}`} className="cursor-pointer rounded-full p-0.5 hover:bg-brand/15">
                <X className="size-3" />
              </button>
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
}

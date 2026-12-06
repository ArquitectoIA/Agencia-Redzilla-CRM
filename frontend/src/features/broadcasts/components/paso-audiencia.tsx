"use client";

import { Aviso, Field, Input, Segmented, Skeleton } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";
import { useTags } from "@/features/contacts/hooks/use-contacts";
import { usePipelines } from "@/features/pipeline/hooks/use-pipeline";
import { useChannels } from "@/features/settings/hooks/use-settings";
import { useMembers } from "@/features/team/hooks/use-team";
import { hoyEnColombia, type Borrador } from "../lib/borrador";
import { MOTIVO_DE_EXCLUSION, type MotivoDeExclusion, type VistaPreviaDeDifusion } from "../types";

interface Opcion {
  id: string;
  nombre: string;
}

/** Varias opciones a la vez: basta con cumplir una de las marcadas (los filtros distintos, en cambio, se cruzan). */
function Opciones({ titulo, opciones, marcadas, onCambio, vacio }: { titulo: string; opciones: Opcion[]; marcadas: string[]; onCambio: (ids: string[]) => void; vacio: string }) {
  return (
    <div role="group" aria-label={titulo} className="space-y-1.5">
      <p className="text-[13px] font-medium">{titulo}</p>
      {opciones.length ? (
        <div className="flex flex-wrap gap-2">
          {opciones.map((o) => {
            const activa = marcadas.includes(o.id);
            return (
              <button
                key={o.id}
                type="button"
                aria-pressed={activa}
                onClick={() => onCambio(activa ? marcadas.filter((id) => id !== o.id) : [...marcadas, o.id])}
                className={cn("min-h-9 rounded-full border px-3 text-[13px] break-words transition", activa ? "border-brand bg-brand text-brand-foreground" : "border-border bg-surface hover:bg-surface-2")}
              >
                {o.nombre}
              </button>
            );
          })}
        </div>
      ) : (
        <p className="text-[12px] text-muted">{vacio}</p>
      )}
    </div>
  );
}

/** Cuántos contactos van, con lo que el servidor cuenta; los que quedan fuera se explican en el último paso. */
export function Conteo({ vista, calculando, error, onReintentar }: { vista: VistaPreviaDeDifusion | undefined; calculando: boolean; error: Error | null; onReintentar: () => void }) {
  if (error) {
    return (
      <Aviso action={<button type="button" className="font-medium underline" onClick={onReintentar}>Reintentar</button>}>
        No pudimos contar los contactos. Inténtalo de nuevo en un momento.
      </Aviso>
    );
  }
  const n = vista?.recipients;
  return (
    <div aria-live="polite" className={cn("rounded-xl bg-surface-2 px-4 py-3", calculando && "opacity-70")}>
      {n === undefined ? (
        <p className="text-[13px] text-muted">{calculando ? "Contando contactos…" : "Elige al menos un filtro para ver cuántos contactos van."}</p>
      ) : (
        <>
          <p data-testid="conteo" className="text-lg font-semibold tabular">
            {new Intl.NumberFormat("es-CO").format(n)} {n === 1 ? "contacto" : "contactos"}
          </p>
          <p className="text-[12px] text-muted">{calculando ? "Actualizando…" : "recibirían el mensaje"}</p>
          {vista && Object.values(vista.excluded).some((v) => v > 0) ? (
            <p className="mt-1 text-[12px] break-words text-muted">
              Aparte quedan fuera: {(Object.keys(MOTIVO_DE_EXCLUSION) as MotivoDeExclusion[]).filter((k) => vista.excluded[k] > 0).map((k) => MOTIVO_DE_EXCLUSION[k](vista.excluded[k])).join(", ")}.
            </p>
          ) : null}
        </>
      )}
    </div>
  );
}

/** Paso 3: a quién, por filtros que se cruzan, o a todos los contactos (una opción aparte). */
export function PasoAudiencia({ borrador, onCambio, vista, calculando, error, onReintentar, hayFiltros }: { borrador: Borrador; onCambio: (cambios: Partial<Borrador>) => void; vista: VistaPreviaDeDifusion | undefined; calculando: boolean; error: Error | null; onReintentar: () => void; hayFiltros: boolean }) {
  const etiquetas = useTags();
  const embudos = usePipelines();
  const equipo = useMembers();
  const canales = useChannels();
  const filtros = borrador.modo === "FILTROS";

  if (etiquetas.isPending || embudos.isPending || equipo.isPending || canales.isPending) return <div role="status" aria-label="Cargando filtros"><Skeleton className="h-48 rounded-2xl" /></div>;
  if (etiquetas.error || embudos.error || equipo.error || canales.error) return <Aviso>No pudimos cargar los filtros. Recarga la página para intentarlo de nuevo.</Aviso>;

  const varios = (embudos.data ?? []).length > 1;
  const etapas = (embudos.data ?? []).flatMap((p) => p.stages.map((s) => ({ id: s.id, nombre: varios ? `${p.name}: ${s.name}` : s.name })));
  const responsables = (equipo.data?.members ?? []).filter((m) => m.isActive && m.role !== "VIEWER").map((m) => ({ id: m.userId, nombre: m.name }));
  const numeros = (canales.data ?? []).filter((c) => c.type === "WHATSAPP").map((c) => ({ id: c.id, nombre: c.name }));
  const hoy = hoyEnColombia();

  return (
    <div className="space-y-5">
      <Segmented
        label="Quién recibe"
        value={borrador.modo}
        onChange={(modo) => onCambio({ modo })}
        options={[
          { value: "FILTROS", label: "Con filtros" },
          { value: "TODOS", label: "Todos los contactos" },
        ]}
      />

      {filtros ? (
        <div className="space-y-5">
          <p className="text-[13px] text-muted">Los filtros se cruzan: cada contacto debe cumplir todos los que marques. Dentro de un mismo filtro, basta con una de las opciones.</p>
          <Opciones titulo="Etiquetas" opciones={(etiquetas.data ?? []).map((t) => ({ id: t.id, nombre: t.name }))} marcadas={borrador.tagIds} onCambio={(tagIds) => onCambio({ tagIds })} vacio="Aún no hay etiquetas." />
          <Opciones titulo="Etapa del embudo" opciones={etapas} marcadas={borrador.stageIds} onCambio={(stageIds) => onCambio({ stageIds })} vacio="Aún no hay etapas." />
          <Opciones titulo="Responsable" opciones={responsables} marcadas={borrador.ownerIds} onCambio={(ownerIds) => onCambio({ ownerIds })} vacio="No hay personas del equipo." />
          <Opciones titulo="Número de WhatsApp por el que habló" opciones={numeros} marcadas={borrador.channelIds} onCambio={(channelIds) => onCambio({ channelIds })} vacio="No hay números de WhatsApp." />
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Último mensaje antes de" hint="Antes de que empiece ese día (hora de Colombia).">
              <Input type="date" aria-label="Último mensaje antes de" max={hoy} value={borrador.antes} onChange={(e) => onCambio({ antes: e.target.value })} />
            </Field>
            <Field label="Último mensaje después de" hint="Desde que termina ese día (hora de Colombia).">
              <Input type="date" aria-label="Último mensaje después de" value={borrador.despues} onChange={(e) => onCambio({ despues: e.target.value })} />
            </Field>
          </div>
        </div>
      ) : (
        <p className="rounded-xl bg-warning/10 px-3 py-2 text-[13px] break-words text-foreground">Se le escribirá a todos los contactos que puedas ver, sin filtrar. Si no es lo que quieres, vuelve a «Con filtros».</p>
      )}

      {!hayFiltros ? <p className="text-[13px] text-muted">Elige al menos un filtro, o «Todos los contactos», para ver cuántos van.</p> : null}
      {hayFiltros ? <Conteo vista={vista} calculando={calculando} error={error} onReintentar={onReintentar} /> : null}
    </div>
  );
}

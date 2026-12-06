"use client";

import { Aviso, Field, Input, Segmented, Skeleton } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";
import { useOpcionesDeAudiencia } from "../hooks/use-opciones-audiencia";
import { DIA_MAXIMO, DIA_MINIMO, errorDeFecha, type Borrador } from "../lib/borrador";
import { CargaDeArchivo } from "./carga-archivo";
import { esCargaPerdida, TEXTO_CARGA_PERDIDA } from "../lib/errores";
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

function ErrorDeFecha({ texto }: { texto: string | null }) {
  return texto ? <p role="alert" className="mt-1 text-[13px] text-danger">{texto}</p> : null;
}

/** Cuántos contactos van, con lo que el servidor cuenta; los que quedan fuera se explican en el último paso. */
export function Conteo({ vista, calculando, error, onReintentar, aTodos = false, onQuitarArchivo }: { vista: VistaPreviaDeDifusion | undefined; calculando: boolean; error: Error | null; onReintentar: () => void; aTodos?: boolean; onQuitarArchivo?: () => void }) {
  // La carga del archivo venció o desapareció: reintentar no sirve; hay que quitar el archivo y subirlo otra vez.
  if (error && esCargaPerdida(error) && onQuitarArchivo) {
    return (
      <Aviso action={<button type="button" className="font-medium underline" onClick={onQuitarArchivo}>Quitar archivo</button>}>
        {TEXTO_CARGA_PERDIDA}
      </Aviso>
    );
  }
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
        <p className="text-[13px] text-muted">{calculando ? "Contando contactos…" : aTodos ? "Resuelve el aviso de arriba para ver cuántos contactos van." : "Elige al menos un filtro para ver cuántos contactos van."}</p>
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
export function PasoAudiencia({ borrador, onCambio, vista, calculando, error, onReintentar, hayFiltros, ocupado, onOcupado, huecosConColumna, onQuitarArchivo }: { /** Hay una subida o confirmación del archivo en curso: no se puede cambiar a «todos». */ ocupado: boolean; onOcupado: (ocupado: boolean) => void; /** Nombres de los datos del mensaje que salen de una columna del archivo. */ huecosConColumna: string[]; onQuitarArchivo: () => void; borrador: Borrador; onCambio: (cambios: Partial<Borrador>) => void; vista: VistaPreviaDeDifusion | undefined; calculando: boolean; error: Error | null; onReintentar: () => void; hayFiltros: boolean }) {
  const { cargando, error: falloOpciones, opciones } = useOpcionesDeAudiencia();
  const filtros = borrador.modo === "FILTROS";

  if (cargando) return <div role="status" aria-label="Cargando filtros"><Skeleton className="h-48 rounded-2xl" /></div>;
  if (falloOpciones) return <Aviso>No pudimos cargar los filtros. Recarga la página para intentarlo de nuevo.</Aviso>;


  return (
    <div className="space-y-5">
      <Segmented
        label="Quién recibe"
        disabled={ocupado}
        value={borrador.modo}
        onChange={(modo) => onCambio({ modo })}
        options={[
          { value: "FILTROS", label: "Con filtros" },
          { value: "TODOS", label: "Todos los contactos" },
        ]}
      />

      {filtros ? (
        <div className="space-y-5">
          <p className="text-[13px] text-muted">Los filtros se cruzan: cada contacto debe cumplir todos los que marques. Dentro de un mismo filtro, basta con una de las opciones. Si además subes un archivo, se suman sus contactos.</p>
          <Opciones titulo="Etiquetas" opciones={opciones.etiquetas} marcadas={borrador.tagIds} onCambio={(tagIds) => onCambio({ tagIds })} vacio="Aún no hay etiquetas." />
          <Opciones titulo="Etapa del embudo" opciones={opciones.etapas} marcadas={borrador.stageIds} onCambio={(stageIds) => onCambio({ stageIds })} vacio="Aún no hay etapas." />
          <Opciones titulo="Responsable" opciones={opciones.responsables} marcadas={borrador.ownerIds} onCambio={(ownerIds) => onCambio({ ownerIds })} vacio="No hay personas del equipo." />
          <Opciones titulo="Número de WhatsApp por el que habló" opciones={opciones.numeros} marcadas={borrador.channelIds} onCambio={(channelIds) => onCambio({ channelIds })} vacio="No hay números de WhatsApp." />
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Último mensaje antes de" hint="Antes de que empiece ese día (hora de Colombia).">
              <Input type="date" aria-label="Último mensaje antes de" min={DIA_MINIMO} max={DIA_MAXIMO} value={borrador.antes} onChange={(e) => onCambio({ antes: e.target.value })} aria-invalid={!!errorDeFecha(borrador.antes)} />
              <ErrorDeFecha texto={errorDeFecha(borrador.antes)} />
            </Field>
            <Field label="Último mensaje después de" hint="Desde que termina ese día (hora de Colombia).">
              <Input type="date" aria-label="Último mensaje después de" min={DIA_MINIMO} max={DIA_MAXIMO} value={borrador.despues} onChange={(e) => onCambio({ despues: e.target.value })} aria-invalid={!!errorDeFecha(borrador.despues)} />
              <ErrorDeFecha texto={errorDeFecha(borrador.despues)} />
            </Field>
          </div>
          <CargaDeArchivo borrador={borrador} onCambio={onCambio} onOcupado={onOcupado} />
        </div>
      ) : (
        <>
          <p className="rounded-xl bg-warning/10 px-3 py-2 text-[13px] break-words text-foreground">Se le escribirá a todos los contactos que puedas ver, sin filtrar. Si no es lo que quieres, vuelve a «Con filtros».</p>
          {huecosConColumna.length ? (
            <Aviso>
              {huecosConColumna.length === 1 ? `El dato «${huecosConColumna[0]}» del mensaje sale` : `Los datos ${huecosConColumna.map((h) => `«${h}»`).join(", ")} del mensaje salen`} de una columna del archivo. Con «Todos los contactos» el archivo no se usa: vuelve a «Con filtros» o cambia {huecosConColumna.length === 1 ? "ese dato" : "esos datos"} en el paso Datos.
            </Aviso>
          ) : null}
        </>
      )}

      {!hayFiltros ? <p className="text-[13px] text-muted">Elige al menos un filtro, sube un archivo, o elige «Todos los contactos», para ver cuántos van.</p> : null}
      {hayFiltros ? <Conteo vista={vista} calculando={calculando} error={error} onReintentar={onReintentar} aTodos={!filtros} onQuitarArchivo={onQuitarArchivo} /> : null}
    </div>
  );
}

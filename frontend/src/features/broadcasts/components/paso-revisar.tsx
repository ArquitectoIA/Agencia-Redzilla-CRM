"use client";

import { Aviso, Field, Input, Skeleton } from "@/components/ui/primitives";
import { Button } from "@/components/ui/button";
import type { ArchivoDeBiblioteca } from "@/features/inbox/lib/biblioteca";
import { nombreLegible } from "@/features/inbox/lib/plantillas";
import type { MessageTemplate } from "@/features/inbox/types";
import { useOpcionesDeAudiencia } from "../hooks/use-opciones-audiencia";
import { destinoDe, hoyEnColombia, notasDeVista, valoresDeVista, type ArchivoConfirmado, type Borrador } from "../lib/borrador";
import { esCargaPerdida, TEXTO_CARGA_PERDIDA, textoDeTope } from "../lib/errores";
import { MOTIVO_DE_EXCLUSION, type FaltaDeDifusion, type MotivoDeExclusion, type VistaPreviaDeDifusion } from "../types";
import { VistaMensaje } from "./vista-mensaje";

export const TEXTO_CASILLA = "Confirmo que tengo permiso de estas personas para escribirles y que soy responsable de este envío";

const entero = (n: number) => new Intl.NumberFormat("es-CO").format(n);
const personas = (n: number) => `${entero(n)} ${n === 1 ? "persona" : "personas"}`;

const FALTA: Partial<Record<FaltaDeDifusion, string>> = {
  TEMPLATE: "La plantilla ya no está aprobada por Meta. Vuelve al paso 1 y elige otra.",
  VARIABLES: "Falta de dónde sale algún dato de la plantilla. Vuelve al paso 2.",
  MEDIA: "Falta el archivo que pide la plantilla. Vuelve al paso 2.",
  AUDIENCE: "La audiencia aún no está lista. Vuelve al paso 3.",
};

/** Por qué no se puede enviar todavía, con las cifras del servidor; `null` si se puede. */
export function impedimento(vista: VistaPreviaDeDifusion): string | null {
  if (vista.over > 0) return textoDeTope(vista.cap, vista.over);
  const falta = vista.missing.find((m) => FALTA[m]);
  if (falta) return FALTA[falta]!;
  if (vista.recipients === 0) return "La audiencia no tiene a nadie a quien enviar. Ajusta los filtros.";
  return null;
}

interface Props {
  borrador: Borrador;
  plantilla: MessageTemplate;
  nombreDelCanal: string;
  archivo: ArchivoDeBiblioteca | null;
  vista: VistaPreviaDeDifusion | undefined;
  calculando: boolean;
  error: Error | null;
  onReintentar: () => void;
  consentimiento: boolean;
  onConsentimiento: (v: boolean) => void;
  avisoDeCasilla: boolean;
  fecha: string;
  hora: string;
  onFecha: (v: string) => void;
  onHora: (v: string) => void;
  errorDeEnvio: string | null;
  /** El envío falló porque la carga del archivo ya no existe: se ofrece quitar el archivo ahí mismo. */
  cargaPerdida: boolean;
  onQuitarArchivo: () => void;
  errorDeHora: string | null;
  enviando: boolean;
  onEnviarAhora: () => void;
  onProgramar: () => void;
}

/** A quién va: los contactos aceptados del archivo (con el nombre aislado), los de los filtros, o los dos sumados. */
function Destino({ filtros, archivo }: { filtros: string; archivo: ArchivoConfirmado | null }) {
  if (!archivo) return <>Contactos con {filtros}</>;
  const n = archivo.accepted;
  return (
    <>
      {n === 1 ? "El contacto aceptado" : `Los ${entero(n)} contactos aceptados`} del archivo «<bdi>{archivo.fileName}</bdi>»{filtros ? ` y los contactos con ${filtros}, sin repetir personas` : ""}
    </>
  );
}

/** Paso 4: resumen, casilla de responsabilidad, y enviar ahora o programar. */
export function PasoRevisar(p: Props) {
  const { vista } = p;
  const { opciones } = useOpcionesDeAudiencia();
  const destino = destinoDe(p.borrador, opciones);
  const aTodos = destino.todos;
  const bloqueo = vista ? impedimento(vista) : null;
  const sePuede = !!vista && !bloqueo && !p.calculando && !p.enviando;
  const excluidos = vista ? (Object.keys(MOTIVO_DE_EXCLUSION) as MotivoDeExclusion[]).filter((k) => vista.excluded[k] > 0) : [];
  const totalFuera = vista ? Object.values(vista.excluded).reduce((a, b) => a + b, 0) : 0;

  return (
    <div className="space-y-6">
      <section aria-label="Resumen" className="grid gap-5 md:grid-cols-2 md:items-start">
        <div className="min-w-0 space-y-4">
          <dl className="grid gap-3 text-[13.5px]">
            <div>
              <dt className="text-[12px] text-muted">Difusión</dt>
              <dd className="font-semibold break-words">{p.borrador.name.trim()}</dd>
            </div>
            <div>
              <dt className="text-[12px] text-muted">Sale desde</dt>
              <dd className="font-semibold break-words">{p.nombreDelCanal}</dd>
            </div>
            <div>
              <dt className="text-[12px] text-muted">Plantilla</dt>
              <dd className="font-semibold break-words">{nombreLegible(p.plantilla.name)}</dd>
            </div>
            <div>
              <dt className="text-[12px] text-muted">Va a</dt>
              <dd data-testid="audiencia" className={aTodos ? "rounded-lg bg-warning/15 px-2 py-1 font-semibold break-words" : "font-semibold break-words"}>
                {aTodos ? "Todos los contactos" : <Destino filtros={destino.filtros} archivo={destino.archivo} />}
              </dd>
            </div>
          </dl>

          {p.error && esCargaPerdida(p.error) ? (
            <Aviso action={<button type="button" className="font-medium underline" onClick={p.onQuitarArchivo}>Quitar archivo</button>}>{TEXTO_CARGA_PERDIDA}</Aviso>
          ) : p.error ? (
            <Aviso action={<button type="button" className="font-medium underline" onClick={p.onReintentar}>Reintentar</button>}>No pudimos contar a quién le llega. Inténtalo de nuevo en un momento.</Aviso>
          ) : !vista ? (
            <div role="status" aria-label="Contando"><Skeleton className="h-24 rounded-xl" /></div>
          ) : (
            <div className="space-y-3" aria-live="polite">
              <div data-testid="destinatarios" className="rounded-xl bg-surface-2 px-4 py-3">
                <p className="text-[12px] text-muted">Les llega a</p>
                <p className="text-lg font-semibold tabular">{personas(vista.recipients)}</p>
              </div>
              <div data-testid="fuera" className="rounded-xl bg-surface-2 px-4 py-3">
                {totalFuera === 0 ? (
                  <p className="text-[13px]">Nadie queda fuera.</p>
                ) : (
                  <>
                    <p className="text-[12px] text-muted">Quedan fuera</p>
                    <p className="font-semibold tabular">{personas(totalFuera)}</p>
                    <ul className="mt-1 list-disc pl-5 text-[13px]">
                      {excluidos.map((k) => (
                        <li key={k}>{MOTIVO_DE_EXCLUSION[k](vista.excluded[k])}</li>
                      ))}
                    </ul>
                  </>
                )}
              </div>
              {bloqueo ? <Aviso tone="danger">{bloqueo}</Aviso> : null}
            </div>
          )}
        </div>
        <div className="min-w-0 space-y-2">
          <p className="text-[13px] font-medium">Así llegará el mensaje</p>
          <VistaMensaje template={p.plantilla} valores={valoresDeVista(p.plantilla, p.borrador)} notas={notasDeVista(p.plantilla, p.borrador)} archivo={p.archivo} />
        </div>
      </section>

      <div className="space-y-2 rounded-xl border border-border p-4">
        <label className="flex cursor-pointer items-start gap-3 text-[13.5px]">
          <input type="checkbox" className="mt-0.5 size-5 shrink-0 accent-[var(--brand)]" checked={p.consentimiento} onChange={(e) => p.onConsentimiento(e.target.checked)} />
          <span>{TEXTO_CASILLA}</span>
        </label>
        {p.avisoDeCasilla && !p.consentimiento ? (
          <p role="alert" className="text-[13px] text-danger">
            Marca la casilla de responsabilidad para continuar.
          </p>
        ) : null}
      </div>

      <div className="space-y-3 rounded-xl border border-border p-4">
        <div>
          <p className="text-[13px] font-semibold">¿Cuándo sale?</p>
          <p className="text-[12px] text-muted">«Enviar ahora» sale de inmediato. Para «Programar» elige fecha y hora de Colombia (sin importar dónde estés).</p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Fecha">
            <Input type="date" aria-label="Fecha" min={hoyEnColombia()} value={p.fecha} onChange={(e) => p.onFecha(e.target.value)} />
          </Field>
          <Field label="Hora (hora de Colombia)">
            <Input type="time" aria-label="Hora (hora de Colombia)" value={p.hora} onChange={(e) => p.onHora(e.target.value)} />
          </Field>
        </div>
        {p.errorDeHora ? (
          <p role="alert" className="text-[13px] text-danger">
            {p.errorDeHora}
          </p>
        ) : null}
      </div>

      {p.errorDeEnvio ? <Aviso action={p.cargaPerdida ? <button type="button" className="font-medium underline" onClick={p.onQuitarArchivo}>Quitar archivo</button> : undefined}>{p.errorDeEnvio}</Aviso> : null}

      <div className="flex flex-wrap items-center justify-end gap-2">
        <Button type="button" variant="secondary" disabled={!sePuede} loading={false} onClick={p.onProgramar}>
          Programar
        </Button>
        <Button type="button" variant="primary" disabled={!sePuede} onClick={p.onEnviarAhora}>
          Enviar ahora
        </Button>
      </div>
    </div>
  );
}

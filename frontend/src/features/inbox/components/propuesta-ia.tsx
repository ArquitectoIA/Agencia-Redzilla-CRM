"use client";

import { useState } from "react";
import { Copy, Pencil, RefreshCw, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/primitives";

/**
 * La respuesta que propone la IA (por el modo entrenamiento o por «Sugerir»), siempre a la vista: se lee entera aunque
 * el chat no tenga cuadro de texto (ventana de 24 h cerrada). Nunca se envía sola: la persona la usa, la corrige, pide
 * otra o la descarta.
 */
export function PropuestaIa({
  texto,
  puedeEscribir,
  motivoSinCaja,
  enLaCaja,
  pensando,
  onUsar,
  onCopiar,
  onOtra,
  onCorregir,
  corrigiendo,
  onDescartar,
}: {
  texto: string;
  puedeEscribir: boolean;
  /** Por qué no hay cuadro de texto (solo cuando `puedeEscribir` es falso). */
  motivoSinCaja: string;
  /** El cuadro ya tiene exactamente esta propuesta. */
  enLaCaja: boolean;
  pensando: boolean;
  onUsar: () => void;
  onCopiar: () => void;
  onOtra: () => void;
  /** «Corregir»: la persona dice qué estuvo mal y la IA rehace la propuesta. Resuelve cuando termina. */
  onCorregir: (frase: string, comoLeccion: boolean) => Promise<boolean>;
  corrigiendo: boolean;
  onDescartar: () => void;
}) {
  const [corrigiendoAbierto, setAbierto] = useState(false);
  const [frase, setFrase] = useState("");
  const [comoLeccion, setComoLeccion] = useState(false);
  const rehacer = async () => {
    if (!frase.trim()) return;
    if (await onCorregir(frase.trim(), comoLeccion)) {
      setAbierto(false);
      setFrase("");
      setComoLeccion(false);
    }
  };
  return (
    <div data-testid="propuesta-ia" className="space-y-2 border-b border-border bg-brand/5 px-3 py-2.5">
      <div className="flex items-center gap-2 text-[12px] font-medium text-brand">
        <Sparkles className="size-3.5 shrink-0" />
        <span className="min-w-0 flex-1 overflow-hidden text-ellipsis whitespace-nowrap">Respuesta propuesta por Redzy</span>
        <button type="button" className="cursor-pointer rounded-md px-2 py-1 font-medium text-muted hover:bg-surface-2 hover:text-foreground" onClick={onDescartar}>
          Descartar
        </button>
      </div>
      <p data-testid="propuesta-ia-texto" className="max-h-28 overflow-y-auto whitespace-pre-wrap rounded-lg border border-border bg-surface px-3 py-2 text-[13px] leading-snug text-foreground">
        {texto}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        {puedeEscribir ? (
          enLaCaja ? (
            <span className="text-[12px] text-muted">Ya está en tu mensaje: edítala y envíala cuando quieras.</span>
          ) : (
            <Button size="sm" variant="primary" onClick={onUsar}>
              Usar esta respuesta
            </Button>
          )
        ) : (
          <>
            <Button size="sm" variant="secondary" onClick={onCopiar}>
              <Copy /> Copiar
            </Button>
            <span className="min-w-0 flex-1 text-[12px] text-muted">{motivoSinCaja}</span>
          </>
        )}
        <Button size="sm" variant="ghost" onClick={() => setAbierto((a) => !a)} className="ml-auto">
          <Pencil /> Corregir
        </Button>
        <Button size="sm" variant="ghost" onClick={onOtra} loading={pensando}>
          {!pensando ? <RefreshCw /> : null} Pedir otra
        </Button>
      </div>
      {corrigiendoAbierto ? (
        <div className="space-y-2 rounded-lg border border-border bg-surface px-3 py-2">
          <Input value={frase} onChange={(e) => setFrase(e.target.value)} placeholder="¿Qué estuvo mal?" maxLength={300} aria-label="¿Qué estuvo mal?" />
          <label className="flex items-center gap-2 text-[12px] text-muted">
            <input type="checkbox" checked={comoLeccion} onChange={(e) => setComoLeccion(e.target.checked)} />
            Sugerir como lección
          </label>
          <div className="flex gap-2">
            <Button size="sm" variant="primary" onClick={rehacer} loading={corrigiendo} disabled={!frase.trim()}>
              Rehacer
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setAbierto(false)}>
              Cancelar
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

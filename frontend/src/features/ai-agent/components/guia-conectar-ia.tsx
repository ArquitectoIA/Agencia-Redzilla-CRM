"use client";

import { useRef, useState } from "react";
import { Dialog as DialogPrimitive } from "radix-ui";
import { ArrowLeft, CheckCircle2, ClipboardPaste, ExternalLink, Eye, EyeOff, ShieldAlert, X, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";
import { useProviders, useSaveProviders, useTestProvider } from "../hooks/use-ai-agent";
import type { ProviderTestResult, ProvidersView } from "../api/ai-agent.service";
import { MAX_LLAVES, PROVEEDORES_GUIA, armarCadena, llavesPropias, mensajeDePrueba, motivoSencillo, type ProveedorGuia } from "./guia-cadena";

/** Todo botón o enlace táctil mide al menos 44 px de alto, en celular y en computador. */
const GRANDE = "min-h-11 min-w-11";
const TITULOS = ["Elige dónde sacar tu llave", "Saca tu llave", "Pega tu llave y pruébala"];

/**
 * «Conecta tu IA»: Redzy te lleva de la mano en tres pasos (elegir proveedor, sacar la llave y pegarla). Un paso por pantalla.
 * En celular sube desde abajo y se cierra con el botón «Cerrar» o deslizando hacia abajo. Solo configura la cadena de
 * atención al cliente; la del trabajo interno no se toca.
 */
export function GuiaConectarIa({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const { data } = useProviders("ATENCION", open);
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 animate-fade-in bg-black/40 backdrop-blur-[2px]" />
        {/* Se vuelve a montar al abrir: la guía siempre empieza en el paso 1. */}
        {data ? <Contenido vista={data} cerrar={() => onOpenChange(false)} /> : (
          <DialogPrimitive.Content aria-describedby={undefined} className="fixed inset-x-0 bottom-0 z-50 rounded-t-2xl bg-surface p-6 text-sm text-muted outline-none md:top-1/2 md:left-1/2 md:bottom-auto md:w-[min(92vw,34rem)] md:-translate-x-1/2 md:-translate-y-1/2 md:rounded-2xl">
            <DialogPrimitive.Title className="sr-only">Conecta tu IA</DialogPrimitive.Title>
            Cargando…
          </DialogPrimitive.Content>
        )}
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

function Contenido({ vista, cerrar }: { vista: ProvidersView; cerrar: () => void }) {
  const guardar = useSaveProviders("ATENCION");
  const probar = useTestProvider();
  const [paso, setPaso] = useState(1);
  const [eleccion, setEleccion] = useState<ProveedorGuia | null>(null);
  const [llave, setLlave] = useState("");
  const [verLlave, setVerLlave] = useState(false);
  const [resultado, setResultado] = useState<{ ok: boolean; texto: string } | null>(null);
  const [acepta, setAcepta] = useState(false);
  const [pegarFallo, setPegarFallo] = useState(false);
  const [listo, setListo] = useState(false);
  // Deslizar hacia abajo desde la manija (solo se ve en celular) cierra la ventana.
  const inicioY = useRef<number | null>(null);
  const [arrastre, setArrastre] = useState(0);
  const ultimoDy = useRef(0);

  const propias = llavesPropias(vista);
  const llena = propias.length >= MAX_LLAVES;
  const modelo = eleccion ? (vista.catalog.find((c) => c.provider === eleccion.provider)?.models[0] ?? "") : "";
  const avisaDatos = !!eleccion && !!vista.catalog.find((c) => c.provider === eleccion.provider)?.mayUseData;
  const llaveLimpia = llave.trim();
  const llaveLista = llaveLimpia.length >= 8;
  const puedeGuardar = !!eleccion && !!modelo && resultado?.ok === true && (!avisaDatos || acepta) && !guardar.isPending;

  function elegir(p: ProveedorGuia) {
    setEleccion(p);
    setLlave("");
    setResultado(null);
    setAcepta(false);
  }

  function cambiaLlave(v: string) {
    setLlave(v);
    // Una llave distinta hay que volver a probarla.
    setResultado(null);
  }

  async function pegar() {
    try {
      const texto = await navigator.clipboard.readText();
      if (!texto.trim()) throw new Error("vacío");
      cambiaLlave(texto.trim());
      setPegarFallo(false);
    } catch {
      // El navegador no dejó leer el portapapeles: se pide pegarla a mano.
      setPegarFallo(true);
    }
  }

  function probarLlave() {
    if (!eleccion) return;
    setResultado(null);
    probar.mutate(
      { provider: eleccion.provider, model: modelo, apiKey: llaveLimpia },
      {
        onSuccess: (r: ProviderTestResult) => setResultado(r.ok ? { ok: true, texto: "¡Funciona! Tu llave responde." } : { ok: false, texto: motivoSencillo(r.error) }),
        onError: (e) => setResultado({ ok: false, texto: mensajeDePrueba(e) }),
      },
    );
  }

  function guardarLlave() {
    if (!eleccion) return;
    guardar.mutate(armarCadena(vista, { provider: eleccion.provider, model: modelo, apiKey: llaveLimpia }), { onSuccess: () => setListo(true) });
  }

  const siguienteOk = paso === 1 ? !!eleccion : true;

  return (
    <DialogPrimitive.Content
      aria-describedby={undefined}
      data-testid="guia-conectar-ia"
      style={arrastre ? { transform: `translateY(${arrastre}px)`, transition: "none" } : undefined}
      className={cn(
        "fixed inset-x-0 bottom-0 z-50 flex max-h-[92dvh] flex-col rounded-t-2xl border border-border bg-surface shadow-pop outline-none animate-slide-up",
        "md:top-1/2 md:right-auto md:bottom-auto md:left-1/2 md:max-h-[90vh] md:w-[min(92vw,34rem)] md:-translate-x-1/2 md:-translate-y-1/2 md:rounded-2xl",
      )}
    >
      {/* Manija: en celular se desliza hacia abajo para cerrar. */}
      <div
        className="grid h-6 shrink-0 touch-none place-items-center md:hidden"
        data-testid="guia-manija"
        onTouchStart={(e) => {
          inicioY.current = e.touches[0].clientY;
          ultimoDy.current = 0;
        }}
        onTouchMove={(e) => {
          if (inicioY.current === null) return;
          ultimoDy.current = Math.max(0, e.touches[0].clientY - inicioY.current);
          setArrastre(ultimoDy.current);
        }}
        onTouchEnd={() => {
          if (ultimoDy.current > 90) cerrar();
          setArrastre(0);
          inicioY.current = null;
        }}
      >
        <span className="h-1 w-10 rounded-full bg-border-input" />
      </div>

      <div className="flex shrink-0 items-start justify-between gap-3 px-5 pt-2 md:pt-5">
        <div className="min-w-0">
          {listo ? null : (
            <p data-testid="guia-progreso" className="text-[13px] font-medium text-muted">
              Paso {paso} de 3
            </p>
          )}
          <DialogPrimitive.Title className="font-display text-lg font-bold break-words">{listo ? "¡Listo! Tu IA ya está conectada" : TITULOS[paso - 1]}</DialogPrimitive.Title>
        </div>
        <DialogPrimitive.Close className={cn("grid shrink-0 place-items-center rounded-full text-muted hover:bg-surface-2 hover:text-foreground", GRANDE)} aria-label="Cerrar">
          <X className="size-5" />
        </DialogPrimitive.Close>
      </div>
      {listo ? null : (
        <div className="mx-5 mt-3 flex shrink-0 gap-1.5" aria-hidden>
          {[1, 2, 3].map((n) => (
            <span key={n} className={cn("h-1.5 flex-1 rounded-full", n <= paso ? "bg-brand" : "bg-border")} />
          ))}
        </div>
      )}

      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
        {listo ? (
          <div data-testid="guia-listo" className="space-y-3 text-sm">
            <p className="flex items-start gap-2">
              <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-success" />
              <span className="min-w-0">Redzy ya responde con tu IA{eleccion ? ` de ${eleccion.nombre}` : ""}. Si una llave se agota, responde la siguiente.</span>
            </p>
            <p className="text-muted">Tienes {propias.length} de {MAX_LLAVES} llaves conectadas.</p>
          </div>
        ) : paso === 1 ? (
          <div role="radiogroup" aria-label="Proveedor" className="space-y-2.5">
            <p className="text-sm text-muted">Las tres opciones son gratis. Si no sabes cuál, elige Groq.</p>
            {PROVEEDORES_GUIA.map((p, i) => {
              const ya = propias.find((c) => c.provider === p.provider);
              const marcado = eleccion?.provider === p.provider;
              return (
                <button
                  key={p.provider}
                  type="button"
                  role="radio"
                  aria-checked={marcado}
                  data-testid={`guia-proveedor-${p.provider}`}
                  onClick={() => elegir(p)}
                  className={cn("flex min-h-11 w-full flex-col gap-1 rounded-xl border p-3.5 text-left transition", marcado ? "border-brand bg-brand-soft" : "border-border hover:bg-surface-2")}
                >
                  <span className="flex flex-wrap items-center gap-2 font-semibold">
                    {p.nombre}
                    {i === 0 ? <span className="rounded-full bg-success/15 px-2 py-0.5 text-[12px] font-medium text-success">Recomendado</span> : null}
                    {ya ? <span className="rounded-full bg-surface-2 px-2 py-0.5 text-[12px] font-medium text-muted">Ya conectada: {ya.keyMask}</span> : null}
                  </span>
                  <span className="text-[13px] break-words text-muted">{p.resumen}</span>
                </button>
              );
            })}
            {llena && !propias.some((c) => c.provider === eleccion?.provider) ? (
              <p data-testid="guia-llena" role="status" className="rounded-lg bg-warning/10 px-3 py-2 text-[13px] break-words text-foreground">
                Ya tienes {MAX_LLAVES} llaves conectadas. Elige una que ya tengas para reemplazarla, o quita una en «Avanzado».
              </p>
            ) : null}
          </div>
        ) : paso === 2 && eleccion ? (
          <div className="space-y-4 text-sm">
            <a
              href={eleccion.enlace}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="guia-enlace"
              className={cn("inline-flex w-full items-center justify-center gap-2 rounded-lg bg-brand px-4 font-semibold text-brand-foreground hover:brightness-110", GRANDE)}
            >
              Abrir {eleccion.nombre} <ExternalLink className="size-4" aria-hidden />
            </a>
            <ol className="list-decimal space-y-2 pl-5 break-words">
              {eleccion.pasos.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ol>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={eleccion.captura} alt={`Así se ve la página de ${eleccion.nombre}: toca el botón «${eleccion.boton}» y copia la llave.`} className="w-full rounded-xl border border-border" data-testid="guia-captura" />
            <p className="text-muted">Cuando la tengas copiada, vuelve aquí y toca «Siguiente».</p>
          </div>
        ) : eleccion ? (
          <div className="space-y-3 text-sm">
            <label htmlFor="guia-llave" className="block font-medium">
              Tu llave de {eleccion.nombre}
            </label>
            <div className="flex gap-2">
              <Input
                id="guia-llave"
                data-testid="guia-llave"
                type={verLlave ? "text" : "password"}
                inputMode="text"
                autoComplete="off"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                enterKeyHint="done"
                value={llave}
                onChange={(e) => cambiaLlave(e.target.value)}
                placeholder={`Empieza con ${eleccion.prefijo}`}
                className="min-h-11 min-w-0 flex-1"
              />
              <Button type="button" variant="secondary" className={GRANDE} aria-label={verLlave ? "Ocultar llave" : "Ver llave"} onClick={() => setVerLlave((v) => !v)}>
                {verLlave ? <EyeOff /> : <Eye />}
              </Button>
            </div>
            <Button type="button" variant="secondary" className={cn("w-full", GRANDE)} data-testid="guia-pegar" onClick={() => void pegar()}>
              <ClipboardPaste /> Pegar lo que copié
            </Button>
            {pegarFallo ? (
              <p role="status" data-testid="guia-pegar-fallo" className="text-[13px] break-words text-muted">
                No pude leer lo que copiaste. Mantén pulsado el campo de arriba y elige «Pegar».
              </p>
            ) : null}
            {llaveLista && !llaveLimpia.startsWith(eleccion.prefijo) ? (
              <p role="status" className="text-[13px] break-words text-warning">
                Las llaves de {eleccion.nombre} empiezan con «{eleccion.prefijo}». Revisa que sea la correcta.
              </p>
            ) : null}
            <Button type="button" variant="secondary" className={cn("w-full", GRANDE)} data-testid="guia-probar" onClick={probarLlave} disabled={!llaveLista} loading={probar.isPending}>
              <Zap /> Probar
            </Button>
            {resultado ? (
              <p data-testid="guia-resultado" role="status" className={cn("flex items-start gap-2 break-words", resultado.ok ? "text-success" : "text-danger")}>
                {resultado.ok ? <CheckCircle2 className="mt-0.5 size-4 shrink-0" /> : null}
                <span className="min-w-0">{resultado.texto}</span>
              </p>
            ) : null}
            {avisaDatos ? (
              <div data-testid="guia-aviso-datos" className="space-y-2 rounded-xl bg-warning/10 p-3 text-[13px]">
                <p className="flex items-start gap-2">
                  <ShieldAlert className="mt-0.5 size-4 shrink-0 text-warning" />
                  <span className="min-w-0 break-words">Con una llave gratuita de {eleccion.nombre}, el proveedor puede usar los mensajes que le enviamos para mejorar sus productos. Para datos sensibles usa una llave de pago.</span>
                </p>
                <label className="flex min-h-11 cursor-pointer items-center gap-3">
                  <input type="checkbox" className="size-5 shrink-0 accent-brand" checked={acepta} onChange={(e) => setAcepta(e.target.checked)} data-testid="guia-acepta" />
                  <span>Entiendo y acepto</span>
                </label>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>

      {/* El botón principal queda siempre visible: el cuerpo es el que se desplaza, no los botones. */}
      <div className="flex shrink-0 gap-2 border-t border-border bg-surface px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        {listo ? (
          <>
            {propias.length < MAX_LLAVES ? (
              <Button type="button" variant="secondary" className={cn("flex-1", GRANDE)} onClick={() => { setListo(false); setPaso(1); setEleccion(null); setLlave(""); setResultado(null); setAcepta(false); }}>
                Agregar otra llave
              </Button>
            ) : null}
            <Button type="button" variant="primary" className={cn("flex-1", GRANDE)} data-testid="guia-cerrar" onClick={cerrar}>
              Terminar
            </Button>
          </>
        ) : (
          <>
            {paso > 1 ? (
              <Button type="button" variant="secondary" className={GRANDE} onClick={() => setPaso(paso - 1)}>
                <ArrowLeft /> Atrás
              </Button>
            ) : null}
            {paso < 3 ? (
              <Button type="button" variant="primary" className={cn("flex-1", GRANDE)} data-testid="guia-siguiente" disabled={!siguienteOk || (paso === 1 && llena && !propias.some((c) => c.provider === eleccion?.provider))} onClick={() => setPaso(paso + 1)}>
                Siguiente
              </Button>
            ) : (
              <Button type="button" variant="primary" className={cn("flex-1", GRANDE)} data-testid="guia-guardar" disabled={!puedeGuardar} loading={guardar.isPending} onClick={guardarLlave}>
                Guardar mi llave
              </Button>
            )}
          </>
        )}
      </div>
    </DialogPrimitive.Content>
  );
}

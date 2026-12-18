"use client";

import { useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Check, Mic, Send, Square } from "lucide-react";
import { HojaInferior } from "@/components/ui/hoja-inferior";
import { Button } from "@/components/ui/button";
import { ApiError } from "@/lib/api/client";
import { cn } from "@/lib/utils";
import { redzyService, type PlanRedzy, type ResultadoRedzy, type VistaPreviaItem } from "../api/redzy.service";
import { CLAVE_ACCIONES } from "../hooks/use-acciones-redzy";
import { useDictado } from "../hooks/use-dictado";
import { useRedzy } from "../store/redzy.store";
import { AvisoDeshacer, SEGUNDOS_DEL_AVISO } from "./aviso-deshacer";
import { ListaAcciones } from "./lista-acciones";

type Pose = "saluda" | "trabaja" | "celebra" | "atiende";
type Fase = "escribir" | "pensando" | "vista" | "ejecutando" | "hecho";
type Pestana = "pedir" | "historial";

const EJEMPLOS = ["Resúmeme el día", "Etiqueta como interesados a los que preguntaron por precio esta semana", "Prepara una difusión de las promociones de diciembre", "Programa un mensaje para Ana en una hora", "Sugiéreme una plantilla de bienvenida"];

/** Una de las poses de Redzy que ya existen (no se crean nuevas). */
function PoseDeRedzy({ pose }: { pose: Pose }) {
  return <Image src={`/redzy/${pose}.webp`} alt="Redzy" width={96} height={96} className="size-16 shrink-0 object-contain sm:size-20" />;
}

function Burbuja({ children, tono }: { children: React.ReactNode; tono?: "aviso" }) {
  return <div className={cn("rounded-2xl rounded-tl-sm px-3.5 py-2.5 text-[15px] leading-snug", tono === "aviso" ? "bg-warning/15 text-foreground" : "bg-surface-2 text-foreground")}>{children}</div>;
}

function Tarjeta({ item }: { item: VistaPreviaItem }) {
  const cerrar = useRedzy((s) => s.cerrar);
  return (
    <li className="rounded-xl border border-border bg-surface p-3" data-testid="redzy-item">
      <p className="text-[15px] font-semibold break-words">{item.title}</p>
      {item.count !== null ? (
        <p className="mt-0.5 text-sm text-muted">
          Afecta a <strong className="text-foreground tabular">{item.count}</strong> {item.count === 1 ? "contacto" : "contactos"}
        </p>
      ) : null}
      {item.examples.length ? (
        <ul className="mt-2 space-y-1 text-sm break-words text-muted">
          {item.examples.map((e) => (
            <li key={e}>• {e}</li>
          ))}
        </ul>
      ) : null}
      {item.warnings.map((w) => (
        <p key={w} className="mt-2 rounded-lg bg-warning/15 px-2.5 py-1.5 text-[13px]">
          {w}
        </p>
      ))}
      {item.blocked ? <p className="mt-2 rounded-lg bg-danger/10 px-2.5 py-1.5 text-[13px] text-danger">{item.blocked}</p> : null}
      {item.href ? (
        <Button asChild variant="secondary" size="lg" className="mt-3 w-full">
          <Link href={item.href} onClick={cerrar}>
            Abrir y revisar <ArrowRight />
          </Link>
        </Button>
      ) : null}
    </li>
  );
}

/** El panel de Redzy: se le escribe o dicta una tarea, muestra lo que hará y la ejecuta solo tras el «Sí, hazlo». */
export function PanelRedzy() {
  const abierto = useRedzy((s) => s.abierto);
  const cerrar = useRedzy((s) => s.cerrar);
  const qc = useQueryClient();
  const [texto, setTexto] = useState("");
  const [fase, setFase] = useState<Fase>("escribir");
  const [plan, setPlan] = useState<PlanRedzy | null>(null);
  const [hechos, setHechos] = useState<ResultadoRedzy[]>([]);
  const [pestana, setPestana] = useState<Pestana>("pedir");
  const [avisoHasta, setAvisoHasta] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const campo = useRef<HTMLTextAreaElement>(null);
  const dictado = useDictado(setTexto);

  const aprobadas = plan?.items.filter((i) => i.approved) ?? [];
  const pose: Pose = error || plan?.needsClarification ? "atiende" : fase === "pensando" || fase === "ejecutando" ? "trabaja" : fase === "hecho" ? "celebra" : "saluda";

  function reiniciar() {
    setTexto("");
    setPlan(null);
    setHechos([]);
    setError(null);
    setFase("escribir");
    setPestana("pedir");
  }
  function alCambiar(v: boolean) {
    if (!v) {
      dictado.parar();
      cerrar();
      // La conversación queda si no terminó; si ya terminó, se empieza limpia la próxima vez.
      if (fase === "hecho") reiniciar();
    }
  }

  async function pedir(frase = texto) {
    const limpio = frase.trim();
    if (limpio.length < 2) return;
    dictado.parar();
    setError(null);
    setFase("pensando");
    try {
      setPlan(await redzyService.pedir(limpio));
      setFase("vista");
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "No pude atender la tarea. Intenta de nuevo.");
      setFase("escribir");
    }
  }

  async function hacerlo() {
    setFase("ejecutando");
    setError(null);
    const listos: ResultadoRedzy[] = [];
    try {
      for (const item of aprobadas) listos.push(await redzyService.ejecutar(item.approved!));
      setHechos(listos);
      setAvisoHasta(Date.now() + SEGUNDOS_DEL_AVISO * 1000);
      setFase("hecho");
      void qc.invalidateQueries();
    } catch (e) {
      // Lo que ya se hizo antes del fallo queda anotado y se puede deshacer desde la lista.
      if (listos.length) void qc.invalidateQueries({ queryKey: CLAVE_ACCIONES });
      setHechos(listos);
      setError(e instanceof ApiError ? e.message : "Algo falló al hacerlo. No se completó todo.");
      setFase("vista");
    }
  }

  const pie =
    fase === "vista" || fase === "ejecutando" ? (
      <div className="flex gap-2">
        <Button variant="secondary" size="lg" className="h-11 flex-1" onClick={reiniciar} disabled={fase === "ejecutando"}>
          Cancelar
        </Button>
        {aprobadas.length ? (
          <Button size="lg" className="h-11 flex-[1.4]" onClick={hacerlo} loading={fase === "ejecutando"}>
            <Check /> Sí, hazlo
          </Button>
        ) : null}
      </div>
    ) : fase === "hecho" ? (
      <div>
        <AvisoDeshacer key={avisoHasta} hechos={hechos} hasta={avisoHasta} />
        <div className="flex gap-2">
          <Button variant="secondary" size="lg" className="h-11 flex-1" onClick={() => setPestana("historial")}>
            Ver lo que hice
          </Button>
          <Button size="lg" className="h-11 flex-1" onClick={reiniciar}>
            Pedirle otra cosa
          </Button>
        </div>
      </div>
    ) : (
      <form
        className="flex items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void pedir();
        }}
      >
        <textarea
          ref={campo}
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          rows={2}
          maxLength={600}
          inputMode="text"
          enterKeyHint="send"
          placeholder={dictado.escuchando ? "Te escucho…" : "Dile a Redzy qué hacer"}
          aria-label="Tarea para Redzy"
          disabled={fase === "pensando"}
          className="min-h-11 min-w-0 flex-1 resize-none rounded-xl border border-border bg-background px-3 py-2.5 text-[16px] outline-none focus:border-brand"
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              void pedir();
            }
          }}
        />
        {dictado.disponible ? (
          <button
            type="button"
            onClick={dictado.escuchando ? dictado.parar : dictado.empezar}
            aria-label={dictado.escuchando ? "Dejar de dictar" : "Dictar por voz"}
            aria-pressed={dictado.escuchando}
            className={cn("grid size-11 shrink-0 place-items-center rounded-full border border-border", dictado.escuchando ? "animate-pulse border-brand bg-brand text-white" : "bg-surface text-foreground hover:bg-surface-2")}
          >
            {dictado.escuchando ? <Square className="size-4" /> : <Mic className="size-5" />}
          </button>
        ) : null}
        <button type="submit" aria-label="Enviar a Redzy" disabled={fase === "pensando" || texto.trim().length < 2} className="grid size-11 shrink-0 place-items-center rounded-full bg-brand text-white disabled:opacity-50">
          <Send className="size-5" />
        </button>
      </form>
    );

  return (
    <HojaInferior
      open={abierto}
      onOpenChange={alCambiar}
      title="Redzy"
      description="Dime una tarea en una frase y la preparo para que la apruebes."
      footer={pestana === "pedir" ? pie : undefined}
      className="max-md:h-dvh max-md:max-h-dvh max-md:rounded-none md:inset-x-auto md:right-6 md:bottom-6 md:mx-0 md:w-[420px] md:rounded-2xl md:border-b"
    >
      <div role="tablist" aria-label="Redzy" className="mb-3 grid grid-cols-2 gap-1 rounded-xl bg-surface-2 p-1">
        {(["pedir", "historial"] as const).map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            id={`redzy-pestana-${t}`}
            aria-selected={pestana === t}
            aria-controls="redzy-contenido"
            onClick={() => setPestana(t)}
            className={cn("min-h-11 rounded-lg px-2 text-sm font-semibold break-words", pestana === t ? "bg-surface text-foreground shadow-sm" : "text-muted hover:text-foreground")}
          >
            {t === "pedir" ? "Pedirle algo" : "Lo que hizo Redzy"}
          </button>
        ))}
      </div>
      <div id="redzy-contenido" role="tabpanel" aria-labelledby={`redzy-pestana-${pestana}`}>
      {pestana === "historial" ? <ListaAcciones /> : <>
      <div className="flex items-start gap-2" data-testid="redzy-panel" data-fase={fase}>
        <PoseDeRedzy pose={pose} />
        <div className="min-w-0 flex-1 space-y-3">
          {fase === "escribir" && !error ? <Burbuja>¡Hola! Soy Redzy. ¿Qué hacemos hoy?</Burbuja> : null}
          {fase === "pensando" ? <Burbuja>Entendiendo tu tarea…</Burbuja> : null}
          {fase === "ejecutando" ? <Burbuja>Manos a la obra…</Burbuja> : null}
          {error ? <Burbuja tono="aviso">{error}</Burbuja> : null}
          {plan && (fase === "vista" || fase === "ejecutando") ? <Burbuja>{plan.message}</Burbuja> : null}
          {fase === "hecho" ? (
            <Burbuja>
              {hechos.map((h) => (
                <p key={h.actionId}>{h.message}</p>
              ))}
            </Burbuja>
          ) : null}
        </div>
      </div>

      {fase === "escribir" ? (
        <div className="mt-4 flex flex-col gap-2">
          <p className="text-xs font-medium text-muted uppercase">Por ejemplo</p>
          {EJEMPLOS.map((e) => (
            <button key={e} type="button" onClick={() => setTexto(e)} className="min-h-11 rounded-xl border border-border bg-surface px-3 py-2 text-left text-sm break-words hover:bg-surface-2">
              {e}
            </button>
          ))}
          {!dictado.disponible ? <p className="text-xs text-muted">Para dictar, usa el micrófono de tu teclado.</p> : null}
          {dictado.error ? <p className="text-xs text-danger">{dictado.error}</p> : null}
        </div>
      ) : null}

      {plan && (fase === "vista" || fase === "ejecutando") && plan.items.length ? (
        <ul className="mt-4 space-y-3" aria-label="Lo que Redzy hará">
          {plan.items.map((item, i) => (
            <Tarjeta key={`${item.type}-${i}`} item={item} />
          ))}
        </ul>
      ) : null}
      </>}
      </div>
    </HojaInferior>
  );
}

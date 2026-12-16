"use client";

import { useRef, useState, type ReactNode } from "react";
import { Dialog as DialogPrimitive } from "radix-ui";
import { Check, MessageCircleQuestion, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge, Card, CardHeader, Skeleton, Textarea } from "@/components/ui/primitives";
import { useActiveAccount } from "@/features/auth/store/session.store";
import type { UnansweredQuestion } from "../api/ai-agent.service";
import { useAnswerQuestion, useDiscardQuestion, useQuestions } from "../hooks/use-ai-agent";

/** Quienes ven y responden la lista: los mismos que ven las lecciones. */
const VEN = ["OWNER", "ADMIN", "MANAGER"];
/** Áreas táctiles de 44 px en celular. */
const TACTIL = "h-11 md:h-9";

/**
 * Ventana que en el celular sube desde abajo y se cierra con la «X», tocando fuera o deslizando hacia abajo;
 * en el computador queda centrada. El botón principal va fijo abajo para que el teclado no lo tape.
 */
function Ventana({ open, onOpenChange, title, description, children, footer }: { open: boolean; onOpenChange: (v: boolean) => void; title: string; description: string; children: ReactNode; footer: ReactNode }) {
  const inicio = useRef<number | null>(null);
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[2px] data-[state=closed]:animate-fade-out data-[state=open]:animate-fade-in" />
        <DialogPrimitive.Content
          data-testid="ventana-responder"
          className="fixed inset-x-0 bottom-0 z-50 flex max-h-[90dvh] flex-col rounded-t-2xl border border-border bg-surface shadow-pop outline-none data-[state=closed]:animate-sheet-down data-[state=open]:animate-sheet-up sm:inset-x-auto sm:top-1/2 sm:bottom-auto sm:left-1/2 sm:w-full sm:max-w-md sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-2xl sm:data-[state=open]:animate-dialog-in"
        >
          <div
            className="flex shrink-0 touch-none justify-center pt-2 sm:hidden"
            aria-hidden
            onTouchStart={(e) => (inicio.current = e.touches[0].clientY)}
            onTouchMove={(e) => {
              if (inicio.current !== null && e.touches[0].clientY - inicio.current > 70) {
                inicio.current = null;
                onOpenChange(false);
              }
            }}
          >
            <span className="h-1.5 w-10 rounded-full bg-border" />
          </div>
          <div className="flex shrink-0 items-start justify-between gap-3 px-5 pt-3">
            <div className="min-w-0">
              <DialogPrimitive.Title className="font-display text-lg font-bold break-words">{title}</DialogPrimitive.Title>
              <DialogPrimitive.Description className="mt-1 text-sm text-muted">{description}</DialogPrimitive.Description>
            </div>
            <DialogPrimitive.Close className="grid size-11 shrink-0 place-items-center rounded-full text-muted hover:bg-surface-2 hover:text-foreground" aria-label="Cerrar">
              <X className="size-5" />
            </DialogPrimitive.Close>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
          <div className="flex shrink-0 flex-col gap-2 border-t border-border bg-surface px-5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:flex-row sm:justify-end">{footer}</div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

/** Escribir (o dictar con el micrófono del teclado) la respuesta; al guardar queda como lección por aprobar. */
function ResponderVentana({ pregunta, max, onClose }: { pregunta: UnansweredQuestion; max: number; onClose: () => void }) {
  const responder = useAnswerQuestion();
  const [texto, setTexto] = useState("");
  const limpio = texto.replace(/\s+/g, " ").trim();
  const guardar = () => responder.mutate({ id: pregunta.id, answer: limpio }, { onSuccess: onClose });

  return (
    <Ventana
      open
      onOpenChange={(v) => !v && onClose()}
      title="Responder esta pregunta"
      description="Tu respuesta queda como una lección por aprobar: Redzy solo la usa cuando tú la apruebas."
      footer={
        <>
          <Button size="lg" variant="primary" className="min-h-11 sm:w-auto" onClick={guardar} loading={responder.isPending} disabled={!limpio}>
            <Check /> Guardar respuesta
          </Button>
          <Button size="lg" variant="secondary" className="min-h-11 sm:w-auto" onClick={onClose}>
            Cancelar
          </Button>
        </>
      }
    >
      <p className="mb-1 text-[12px] font-medium text-muted">El cliente preguntó</p>
      <p data-testid="pregunta-del-cliente" className="mb-4 rounded-xl bg-surface-2 px-3 py-2.5 text-[14px] leading-snug break-words whitespace-pre-wrap">
        {pregunta.question}
      </p>
      <label htmlFor="respuesta-pregunta" className="mb-1.5 block text-[13px] font-medium">
        Tu respuesta
      </label>
      <Textarea
        id="respuesta-pregunta"
        data-testid="respuesta-pregunta"
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
        maxLength={max}
        rows={4}
        inputMode="text"
        enterKeyHint="done"
        autoCapitalize="sentences"
        autoComplete="off"
        spellCheck
        lang="es"
        placeholder="Escribe o dicta la respuesta con el micrófono del teclado"
        className="min-h-28 text-base md:text-sm"
      />
      <p className="mt-1.5 flex items-start justify-between gap-3 text-[12px] text-muted">
        <span>Toca el micrófono de tu teclado para dictarla.</span>
        <span data-testid="contador-respuesta" className="shrink-0 tabular-nums">
          {limpio.length} / {max}
        </span>
      </p>
    </Ventana>
  );
}

function Pendiente({ pregunta, max }: { pregunta: UnansweredQuestion; max: number }) {
  const [abierta, setAbierta] = useState(false);
  const descartar = useDiscardQuestion();
  return (
    <li data-testid="pregunta-pendiente" className="space-y-2.5 rounded-xl border border-border bg-surface px-3 py-3">
      <p className="text-[14px] leading-snug break-words whitespace-pre-wrap">{pregunta.question}</p>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <span className="text-[12px] text-muted">{new Date(pregunta.createdAt).toLocaleDateString("es", { day: "numeric", month: "short" })}</span>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Button size="md" variant="primary" className={TACTIL} onClick={() => setAbierta(true)}>
            Responder
          </Button>
          <Button size="md" variant="ghost" className={TACTIL} onClick={() => descartar.mutate(pregunta.id)} disabled={descartar.isPending}>
            Quitar
          </Button>
        </div>
      </div>
      {abierta ? <ResponderVentana pregunta={pregunta} max={max} onClose={() => setAbierta(false)} /> : null}
    </li>
  );
}

/** «Preguntas sin respuesta»: lo que la IA dijo que no sabía contestar. Responderlo la enseña (después de que tú apruebes la lección). */
export function PreguntasCard() {
  const account = useActiveAccount();
  const puede = !!account && VEN.includes(account.role);
  const { data, isPending } = useQuestions(puede);

  if (!puede) return null;
  if (isPending || !data) return <Skeleton className="h-40 rounded-2xl" />;

  return (
    <Card data-testid="preguntas-sin-respuesta">
      <CardHeader
        title={
          <span className="flex items-center gap-2">
            <MessageCircleQuestion className="size-5 text-brand" /> Preguntas sin respuesta
            {data.pending.length ? <Badge tone="brand">{data.pending.length}</Badge> : null}
          </span>
        }
        description="Cuando Redzy no sabe qué contestar, guarda aquí lo que preguntó el cliente. Escribe la respuesta y queda como una lección por aprobar."
      />
      <div className="space-y-5 p-5">
        {!data.pending.length ? <p className="text-sm text-muted">No hay preguntas por responder. Cuando Redzy no sepa algo, aparecerá aquí.</p> : null}
        {data.pending.length ? (
          <ul className="space-y-2">
            {data.pending.map((q) => (
              <Pendiente key={q.id} pregunta={q} max={data.maxAnswer} />
            ))}
          </ul>
        ) : null}
        {data.resolved.length ? (
          <section className="space-y-2">
            <h4 className="text-[13px] font-semibold">Ya resueltas</h4>
            <ul className="space-y-2">
              {data.resolved.map((q) => (
                <li key={q.id} data-testid="pregunta-resuelta" className="rounded-xl border border-border bg-surface-2/50 px-3 py-2.5 text-[13px] leading-snug break-words">
                  <p className="text-muted">{q.question}</p>
                  {q.status === "ANSWERED" ? <p className="mt-1">{q.answer}</p> : <p className="mt-1 text-muted italic">Quitada de la lista</p>}
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </div>
    </Card>
  );
}

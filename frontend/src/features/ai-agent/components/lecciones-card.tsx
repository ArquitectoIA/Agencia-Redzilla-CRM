"use client";

import { useState } from "react";
import { Check, Pencil, Sparkles, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge, Card, CardHeader, Input, Skeleton } from "@/components/ui/primitives";
import { useActiveAccount } from "@/features/auth/store/session.store";
import type { Lesson } from "../api/ai-agent.service";
import { useDecideLesson, useLessons, useProposeLessons } from "../hooks/use-ai-agent";

/** Quienes aprueban lo que la IA usa con todos los clientes; la gerencia solo mira. */
const DECIDEN = ["OWNER", "ADMIN"];
const LARGO_MAXIMO = 300;

/** Una lección por aprobar: se puede aprobar tal cual, editar antes o descartar. */
function Pendiente({ lesson, puede }: { lesson: Lesson; puede: boolean }) {
  const decidir = useDecideLesson();
  const [editando, setEditando] = useState(false);
  const [texto, setTexto] = useState(lesson.text);
  const aprobar = () => decidir.mutate({ id: lesson.id, action: "approve", ...(editando && texto.trim() !== lesson.text ? { text: texto.trim() } : {}) });

  return (
    <li data-testid="leccion-pendiente" className="space-y-2 rounded-xl border border-border bg-surface px-3 py-2.5">
      {editando ? (
        <Input value={texto} onChange={(e) => setTexto(e.target.value)} maxLength={LARGO_MAXIMO} aria-label="Texto de la lección" />
      ) : (
        <p className="text-[13.5px] leading-snug">{lesson.text}</p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {lesson.origin === "CORRECTION" ? <Badge>corrección del equipo</Badge> : lesson.origin === "QUESTION" ? <Badge>respuesta a una pregunta</Badge> : <Badge tone="brand">propuesta por la IA</Badge>}
        {puede ? (
          <div className="ml-auto flex flex-wrap gap-1.5">
            <Button size="sm" variant="primary" onClick={aprobar} loading={decidir.isPending} disabled={editando && !texto.trim()}>
              <Check /> Aprobar
            </Button>
            {!editando ? (
              <Button size="sm" variant="secondary" onClick={() => setEditando(true)}>
                <Pencil /> Editar
              </Button>
            ) : null}
            <Button size="sm" variant="ghost" onClick={() => decidir.mutate({ id: lesson.id, action: "discard" })} disabled={decidir.isPending}>
              <X /> Descartar
            </Button>
          </div>
        ) : null}
      </div>
    </li>
  );
}

/** Una lección en uso (o apagada): se puede desactivar o volver a aprobar. */
function EnUso({ lesson, puede, apagada }: { lesson: Lesson; puede: boolean; apagada?: boolean }) {
  const decidir = useDecideLesson();
  return (
    <li data-testid={apagada ? "leccion-apagada" : "leccion-activa"} className="flex items-start gap-3 rounded-xl border border-border bg-surface px-3 py-2.5">
      <p className={`min-w-0 flex-1 text-[13.5px] leading-snug ${apagada ? "text-muted line-through" : ""}`}>{lesson.text}</p>
      {puede ? (
        apagada ? (
          <Button size="sm" variant="secondary" onClick={() => decidir.mutate({ id: lesson.id, action: "approve" })} loading={decidir.isPending}>
            Volver a activar
          </Button>
        ) : (
          <Button size="sm" variant="ghost" onClick={() => decidir.mutate({ id: lesson.id, action: "disable" })} loading={decidir.isPending}>
            Desactivar
          </Button>
        )
      ) : null}
    </li>
  );
}

/**
 * Lecciones de la cuenta: reglas cortas que la IA de atención usa al responder. La IA de trabajo interno las propone con
 * las correcciones del equipo y solo se usan las que una persona aprueba.
 */
export function LeccionesCard() {
  const account = useActiveAccount();
  const puede = !!account && DECIDEN.includes(account.role);
  const { data, isPending } = useLessons();
  const proponer = useProposeLessons();

  if (isPending || !data) return <Skeleton className="h-56 rounded-2xl" />;
  const vacio = !data.pending.length && !data.active.length && !data.disabled.length;

  return (
    <Card data-testid="lecciones">
      <CardHeader
        title="Lecciones"
        description="Reglas cortas que la IA que atiende a tus clientes usa al responder. La IA de trabajo interno las propone con las correcciones de tu equipo; solo se usan las que tú apruebas."
        action={
          puede ? (
            <Button size="sm" variant="secondary" onClick={() => proponer.mutate()} loading={proponer.isPending}>
              <Sparkles /> Proponer lecciones ahora
            </Button>
          ) : null
        }
      />
      <div className="space-y-5 p-5">
        {vacio ? (
          <p className="text-sm text-muted">Todavía no hay lecciones. Aparecen cuando el equipo corrige respuestas de la IA: edita lo que propone, usa «Corregir» en el chat o pídelas con el botón de arriba.</p>
        ) : null}

        {data.pending.length ? (
          <section className="space-y-2">
            <h4 className="text-[13px] font-semibold">Por aprobar ({data.pending.length})</h4>
            <ul className="space-y-2">
              {data.pending.map((l) => (
                <Pendiente key={l.id} lesson={l} puede={puede} />
              ))}
            </ul>
          </section>
        ) : null}

        {data.active.length ? (
          <section className="space-y-2">
            <h4 className="text-[13px] font-semibold">Activas ({data.active.length})</h4>
            <ul className="space-y-2">
              {data.active.map((l) => (
                <EnUso key={l.id} lesson={l} puede={puede} />
              ))}
            </ul>
          </section>
        ) : null}

        {data.disabled.length ? (
          <section className="space-y-2">
            <h4 className="text-[13px] font-semibold">Apagadas ({data.disabled.length})</h4>
            <ul className="space-y-2">
              {data.disabled.map((l) => (
                <EnUso key={l.id} lesson={l} puede={puede} apagada />
              ))}
            </ul>
          </section>
        ) : null}

        <p className="text-[12px] text-muted">
          {data.capacity.used} de {data.capacity.max} lecciones activas · {data.capacity.chars} de {data.capacity.maxChars} caracteres
        </p>
      </div>
    </Card>
  );
}

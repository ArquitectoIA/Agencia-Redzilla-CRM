"use client";

import { useState } from "react";
import { CalendarClock, Check, Sparkles } from "lucide-react";
import { format, isPast, isToday } from "date-fns";
import { es } from "date-fns/locale";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/primitives";
import { useNextAction, useTaskMutations } from "@/features/tasks";
import { cn } from "@/lib/utils";

function inHours(h: number) {
  const d = new Date(Date.now() + h * 3_600_000);
  d.setMinutes(0, 0, 0);
  return d;
}

/**
 * Siguiente acción arriba de cada chat: qué sigue, quién y para cuándo.
 * Al marcarla hecha se abre la siguiente ya llena (reducción de fricción).
 */
export function NextActionBar({ conversationId, personId }: { conversationId: string; personId: string }) {
  const { data: task } = useNextAction(conversationId);
  const { create, complete } = useTaskMutations();
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState("Dar seguimiento");
  const [due, setDue] = useState(() => format(inHours(24), "yyyy-MM-dd'T'HH:mm"));

  function schedule() {
    create.mutate(
      { title, dueAt: new Date(due).toISOString(), conversationId, personId, isNextAction: true },
      { onSuccess: () => setEditing(false) },
    );
  }

  if (editing || (!task && editing)) {
    return (
      <div className="flex flex-wrap items-center gap-2 border-b border-border bg-surface px-4 py-2">
        <CalendarClock className="size-4 text-brand" />
        <Input value={title} onChange={(e) => setTitle(e.target.value)} className="h-8 max-w-64 flex-1" autoFocus onKeyDown={(e) => e.key === "Enter" && schedule()} />
        <Input type="datetime-local" value={due} onChange={(e) => setDue(e.target.value)} className="h-8 w-auto" />
        <Button size="sm" variant="primary" onClick={schedule} loading={create.isPending}>
          Programar
        </Button>
        <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>
          Cancelar
        </Button>
      </div>
    );
  }

  if (!task) {
    return (
      <button
        onClick={() => setEditing(true)}
        className="flex w-full items-center gap-2 border-b border-warning/30 bg-warning/10 px-4 py-2 text-left text-[13px] text-warning transition hover:bg-warning/15"
      >
        <CalendarClock className="size-4" />
        <span className="font-medium">Programe la siguiente acción</span>
        <span className="text-warning/80">· Ninguna conversación debería quedar sin un siguiente paso.</span>
      </button>
    );
  }

  const due_ = new Date(task.dueAt);
  const overdue = isPast(due_);
  const label = overdue ? "Vencida" : isToday(due_) ? "Hoy" : "Próxima";
  return (
    <div className={cn("flex items-center gap-3 border-b px-4 py-2 text-[13px]", overdue ? "border-danger/20 bg-danger/[0.07]" : "border-border bg-surface")}>
      <CalendarClock className={cn("size-4 shrink-0", overdue ? "text-danger" : "text-brand")} />
      <div className="min-w-0 flex-1">
        <span className="font-medium">{task.title}</span>
        <span className={cn("ml-2", overdue ? "font-semibold text-danger" : "text-muted")}>
          {label} · {format(due_, "EEE d MMM, HH:mm", { locale: es })}
        </span>
        {task.suggestedByAi && task.reason ? (
          <span className="ml-2 inline-flex items-center gap-1 text-muted">
            <Sparkles className="size-3 text-brand" /> {task.reason}
          </span>
        ) : null}
      </div>
      <Button
        size="sm"
        variant="secondary"
        onClick={() =>
          complete.mutate(
            { id: task.id },
            {
              onSuccess: () => {
                setTitle("Dar seguimiento");
                setDue(format(inHours(24), "yyyy-MM-dd'T'HH:mm"));
                setEditing(true);
              },
            },
          )
        }
      >
        <Check /> Hecha
      </Button>
    </div>
  );
}

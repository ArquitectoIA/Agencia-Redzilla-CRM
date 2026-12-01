"use client";

import Link from "next/link";
import { useState } from "react";
import { addDays, format, isPast, startOfWeek } from "date-fns";
import { es } from "date-fns/locale";
import { CalendarClock, Check, MessageCircle, Plus, Sparkles, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge, Card, Field, Input, Segmented, Skeleton } from "@/components/ui/primitives";
import { Dialog } from "@/components/ui/overlays";
import { PageContainer, PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/brand/brand";
import { useActiveAccount } from "@/features/auth/store/session.store";
import { useMemberMap } from "@/features/team";
import { cn } from "@/lib/utils";
import { useTaskCounts, useTaskMutations, useTasks, type Task, type TaskBucket } from "..";

function TaskRow({ t, showOwner }: { t: Task; showOwner?: string }) {
  const { complete } = useTaskMutations();
  const overdue = t.status === "OPEN" && isPast(new Date(t.dueAt));
  return (
    <li className="group flex items-center gap-3 rounded-xl px-3 py-3 hover:bg-surface-2/60">
      <button
        onClick={() => complete.mutate({ id: t.id })}
        disabled={t.status !== "OPEN"}
        className={cn("grid size-5 shrink-0 place-items-center rounded-full border-2 transition", t.status === "DONE" ? "border-success bg-success text-white" : "border-border hover:border-success")}
        aria-label="Marcar hecho"
      >
        {t.status === "DONE" ? <Check className="size-3" /> : null}
      </button>
      <div className="min-w-0 flex-1">
        <p className={cn("truncate text-[14px] font-medium", t.status !== "OPEN" && "text-muted line-through")}>{t.title}</p>
        <p className="flex items-center gap-1.5 text-[12px] text-muted">
          <span className={cn(overdue && "font-semibold text-danger")}>{format(new Date(t.dueAt), "EEE d MMM · HH:mm", { locale: es })}</span>
          {t.person?.name ? <span>· {t.person.name}</span> : null}
          {showOwner ? <span>· {showOwner}</span> : null}
          {t.suggestedByAi ? (
            <span className="inline-flex items-center gap-0.5 text-brand">
              · <Sparkles className="size-3" /> IA
            </span>
          ) : null}
        </p>
      </div>
      {overdue ? <Badge tone="danger">Vencido</Badge> : null}
      {t.conversationId ? (
        <Button size="icon-sm" variant="ghost" asChild>
          <Link href={`/bandeja/${t.conversationId}`} aria-label="Abrir conversación">
            <MessageCircle />
          </Link>
        </Button>
      ) : null}
      {t.status === "OPEN" ? (
        <Button size="icon-sm" variant="ghost" className="opacity-0 group-hover:opacity-100" onClick={() => complete.mutate({ id: t.id, status: "DISMISSED" })} aria-label="Descartar">
          <X />
        </Button>
      ) : null}
    </li>
  );
}

export function TasksPage() {
  const account = useActiveAccount();
  const [bucket, setBucket] = useState<TaskBucket>("today");
  const [mine, setMine] = useState(account?.role === "ADVISOR");
  const [view, setView] = useState<"list" | "week">("list");
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ title: "", due: format(addDays(new Date(), 1), "yyyy-MM-dd'T'09:00") });
  const { data: counts } = useTaskCounts();
  const weekStart = startOfWeek(new Date(), { weekStartsOn: 1 });
  const list = useTasks(view === "week" ? { bucket: "all", mine, from: weekStart.toISOString(), to: addDays(weekStart, 7).toISOString() } : { bucket, mine });
  const { create } = useTaskMutations();
  const members = useMemberMap();

  return (
    <PageContainer className="space-y-5">
      <PageHeader
        title="Seguimientos"
        description="Lo que prometiste hacer, con fecha. Se programan desde la conversación o la oportunidad."
        actions={
          <>
            <Segmented value={view} onChange={setView} options={[{ value: "list", label: "Lista" }, { value: "week", label: "Semana" }]} />
            <Button variant="primary" onClick={() => setCreating(true)}>
              <Plus /> Nuevo
            </Button>
          </>
        }
      />
      <div className="flex flex-wrap items-center gap-2">
        {view === "list" ? (
          <Segmented
            value={bucket}
            onChange={setBucket}
            options={[
              { value: "overdue", label: <span>Vencidos {counts?.overdue ? <b className="text-danger">{counts.overdue}</b> : null}</span> },
              { value: "today", label: <span>Hoy {counts?.today ? <b>{counts.today}</b> : null}</span> },
              { value: "upcoming", label: <span>Próximos {counts?.upcoming ? <b>{counts.upcoming}</b> : null}</span> },
              { value: "done", label: "Hechos" },
            ]}
          />
        ) : null}
        {account?.role !== "ADVISOR" ? (
          <label className="ml-auto flex items-center gap-2 text-sm">
            <input type="checkbox" checked={mine} onChange={(e) => setMine(e.target.checked)} className="accent-[var(--brand)]" /> Solo los míos
          </label>
        ) : null}
      </div>

      {view === "list" ? (
        <Card className="p-2">
          {list.isPending ? (
            <div className="space-y-2 p-3">
              <Skeleton className="h-12" />
              <Skeleton className="h-12" />
            </div>
          ) : list.data?.length ? (
            <ul>
              {list.data.map((t) => (
                <TaskRow key={t.id} t={t} showOwner={!mine ? members.get(t.assigneeId)?.name : undefined} />
              ))}
            </ul>
          ) : (
            <EmptyState compact title={bucket === "overdue" ? "Nada vencido 🙌" : "Sin seguimientos aquí"} description="Programa la siguiente acción desde cada conversación para que nada se enfríe." />
          )}
        </Card>
      ) : (
        <div className="grid gap-3 md:grid-cols-7">
          {Array.from({ length: 7 }).map((_, i) => {
            const day = addDays(weekStart, i);
            const tasks = list.data?.filter((t) => new Date(t.dueAt).toDateString() === day.toDateString()) ?? [];
            const today = day.toDateString() === new Date().toDateString();
            return (
              <Card key={i} className={cn("min-h-40 p-3", today && "ring-2 ring-brand/30")}>
                <p className={cn("mb-2 text-[12px] font-semibold capitalize", today ? "text-brand" : "text-muted")}>{format(day, "EEE d", { locale: es })}</p>
                <div className="space-y-1.5">
                  {tasks.map((t) => (
                    <div key={t.id} className={cn("rounded-lg px-2 py-1.5 text-[12px]", t.status === "DONE" ? "bg-success/10 text-muted line-through" : "bg-surface-2")}>
                      <span className="font-semibold">{format(new Date(t.dueAt), "HH:mm")}</span> {t.title}
                    </div>
                  ))}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <Dialog
        open={creating}
        onOpenChange={setCreating}
        title="Nuevo seguimiento"
        footer={
          <Button
            variant="primary"
            disabled={!form.title.trim()}
            loading={create.isPending}
            onClick={() => create.mutate({ title: form.title, dueAt: new Date(form.due).toISOString() }, { onSuccess: () => setCreating(false) })}
          >
            <CalendarClock /> Programar
          </Button>
        }
      >
        <div className="space-y-3">
          <Field label="¿Qué hay que hacer?">
            <Input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} autoFocus placeholder="Llamar para confirmar el pago" />
          </Field>
          <Field label="¿Para cuándo?">
            <Input type="datetime-local" value={form.due} onChange={(e) => setForm({ ...form, due: e.target.value })} />
          </Field>
        </div>
      </Dialog>
    </PageContainer>
  );
}

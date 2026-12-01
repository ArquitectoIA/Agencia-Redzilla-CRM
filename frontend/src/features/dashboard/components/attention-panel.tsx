"use client";

import Link from "next/link";
import { AlarmClock, CalendarClock, Hourglass, Inbox, UserX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, Skeleton } from "@/components/ui/primitives";
import { EmptyState } from "@/components/brand/brand";
import { useTaskMutations } from "@/features/tasks";
import { timeAgo } from "@/lib/format";
import { useAttention } from "../hooks/use-analytics";

/** «Requiere su atención»: cada fila con un botón para resolverla ahí mismo. */
export function AttentionPanel({ title = "Requiere su atención" }: { title?: string }) {
  const { data, isPending } = useAttention();
  const { complete } = useTaskMutations();

  const rows = data
    ? [
        ...data.overdueConversations.map((c) => ({
          key: `c${c.id}`,
          icon: <AlarmClock className="text-danger" />,
          title: `${c.person.name ?? "Cliente"} espera respuesta`,
          meta: `SLA vencido ${timeAgo(c.slaDueAt)}`,
          action: (
            <Button size="sm" variant="primary" asChild>
              <Link href={`/bandeja/${c.id}`}>Responder</Link>
            </Button>
          ),
        })),
        ...data.overdueTasks.map((t) => ({
          key: `t${t.id}`,
          icon: <CalendarClock className="text-warning" />,
          title: t.title,
          meta: `${t.person?.name ?? ""} · venció ${timeAgo(t.dueAt)}`,
          action: (
            <div className="flex gap-1.5">
              {t.conversationId ? (
                <Button size="sm" variant="ghost" asChild>
                  <Link href={`/bandeja/${t.conversationId}`}>Abrir</Link>
                </Button>
              ) : null}
              <Button size="sm" variant="secondary" onClick={() => complete.mutate({ id: t.id })}>
                Completar
              </Button>
            </div>
          ),
        })),
        ...data.unassigned.map((c) => ({
          key: `u${c.id}`,
          icon: <UserX className="text-info" />,
          title: `${c.person.name ?? "Cliente"} sin asignar`,
          meta: `Último mensaje ${timeAgo(c.lastMessageAt)}`,
          action: (
            <Button size="sm" variant="secondary" asChild>
              <Link href={`/bandeja/${c.id}`}>Asignar</Link>
            </Button>
          ),
        })),
        ...data.staleOpportunities.map((o) => ({
          key: `o${o.id}`,
          icon: <Hourglass className="text-muted" />,
          title: `${o.title} está estancada`,
          meta: `${o.days} días en ${o.stage}`,
          action: (
            <Button size="sm" variant="ghost" asChild>
              <Link href="/pipeline">Ver embudo</Link>
            </Button>
          ),
        })),
      ]
    : [];

  return (
    <Card>
      <CardHeader
        title={title}
        description={data ? `${rows.length} pendientes · ${data.unansweredCount} conversaciones sin responder` : undefined}
        action={
          <Button size="sm" variant="ghost" asChild>
            <Link href="/bandeja">
              <Inbox /> Bandeja
            </Link>
          </Button>
        }
      />
      <div className="px-2 pt-2 pb-2">
        {isPending ? (
          <div className="space-y-2 p-3">
            <Skeleton className="h-10" />
            <Skeleton className="h-10" />
          </div>
        ) : rows.length === 0 ? (
          <EmptyState compact title="Todo al día ✨" description="No hay nada vencido. Buen trabajo." />
        ) : (
          <ul>
            {rows.slice(0, 8).map((r) => (
              <li key={r.key} className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl px-3 py-2.5 hover:bg-surface-2/60">
                <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-surface-2 [&_svg]:size-4">{r.icon}</span>
                <div className="min-w-0 flex-1 basis-40">
                  <p className="truncate text-[13.5px] font-medium">{r.title}</p>
                  <p className="truncate text-[12px] text-muted">{r.meta}</p>
                </div>
                <div className="ml-auto shrink-0">{r.action}</div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Card>
  );
}

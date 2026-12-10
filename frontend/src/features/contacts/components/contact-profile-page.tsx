"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { ArrowLeft, CalendarClock, Fingerprint, MessageCircle, StickyNote, Trophy, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Avatar, Badge, Card, CardHeader, Skeleton, TagChip, Textarea } from "@/components/ui/primitives";
import { PageContainer } from "@/components/layout/page-header";
import { useActiveAccount } from "@/features/auth/store/session.store";
import { useMemberMap } from "@/features/team";
import { ChannelIcon } from "@/features/inbox/components/channel-icon";
import { NewOpportunityDialog } from "@/features/pipeline/components/new-opportunity-dialog";
import { formatMoney, formatPhone, fullDate, timeAgo } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useContactMutations, useContactProfile } from "../hooks/use-contacts";
import { IDENTIFIER_LABEL } from "../types";

const TIMELINE_ICON = {
  conversation: MessageCircle,
  opportunity: Trophy,
  task: CalendarClock,
  note: StickyNote,
  identity: Fingerprint,
};

/**
 * Si se llegó desde el embudo, la flecha de arriba regresa al embudo (con sus filtros) y no a Contactos.
 * Solo se acepta una dirección interna (empieza con una sola «/»): nunca una que lleve a otro sitio.
 */
function useDestinoDeVuelta(): { href: string; nombre: string } | null {
  const volver = useSearchParams().get("volver");
  if (!volver || !volver.startsWith("/") || volver.startsWith("//") || volver.startsWith("/\\")) return null;
  return { href: volver, nombre: volver.startsWith("/pipeline") ? "Embudo de ventas" : "Volver" };
}

/** Hoja de vida: todo lo que la plataforma sabe de la persona en una sola página. */
export function ContactProfilePage({ personId }: { personId: string }) {
  const account = useActiveAccount();
  const volver = useDestinoDeVuelta();
  const { data, isPending } = useContactProfile(personId);
  const members = useMemberMap();
  const mutations = useContactMutations(personId);
  const [note, setNote] = useState("");
  const [creatingOpp, setCreatingOpp] = useState(false);
  const [filter, setFilter] = useState<string>("all");

  if (isPending || !data) {
    return (
      <PageContainer className="space-y-4">
        <Skeleton className="h-28 rounded-2xl" />
        <div className="grid gap-4 lg:grid-cols-3">
          <Skeleton className="h-64 rounded-2xl" />
          <Skeleton className="h-64 rounded-2xl lg:col-span-2" />
        </div>
      </PageContainer>
    );
  }

  const { person, opportunities, conversations, timeline, stats } = data;
  const openOpp = opportunities.find((o) => o.stage?.kind === "OPEN");
  const owner = person.ownerId ? members.get(person.ownerId) : undefined;
  const lastConversation = conversations[0];

  return (
    <PageContainer className="space-y-5">
      <Link href={volver?.href ?? "/contactos"} className="inline-flex items-center gap-1 text-sm text-muted hover:text-foreground">
        <ArrowLeft className="size-4" /> {volver?.nombre ?? "Contactos"}
      </Link>

      {/* Encabezado: nombre grande, etapa, dueño, puntaje y accesos directos */}
      <Card className="flex flex-wrap items-center gap-5 p-5">
        <Avatar name={person.name} size={64} />
        <div className="min-w-0 flex-1">
          <h1 className="font-display text-2xl font-bold">{person.name ?? "Sin nombre"}</h1>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-[13px] text-muted">
            {openOpp?.stage ? <Badge tone="brand">{openOpp.stage.name}</Badge> : null}
            {owner ? (
              <span className="inline-flex items-center gap-1">
                <UserRound className="size-3.5" /> {owner.name}
              </span>
            ) : null}
            {person.score != null ? <span>· Puntaje {person.score}/100</span> : null}
            {person.city ? <span>· {person.city}</span> : null}
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {person.tags.map((t) => (
              <TagChip key={t.tag.id} name={t.tag.name} color={t.tag.color} ai={t.source === "AI"} />
            ))}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {lastConversation ? (
            <Button variant="primary" asChild>
              <Link href={`/bandeja/${lastConversation.id}`}>
                <MessageCircle /> Escribir
              </Link>
            </Button>
          ) : null}
          <Button variant="secondary" onClick={() => setCreatingOpp(true)}>
            <Trophy /> Nueva {account?.saleLabel?.toLowerCase()}
          </Button>
        </div>
      </Card>

      <div className="grid gap-5 lg:grid-cols-[1fr_1.6fr]">
        <div className="space-y-5">
          <Card>
            <CardHeader title="Resumen de la relación" description="Escrito por la IA con cada conversación" />
            <p className="px-5 pt-2 pb-5 text-[14px] leading-relaxed text-foreground/90">{person.summary ?? "Todavía no hay suficiente información para un resumen."}</p>
          </Card>

          <Card>
            <CardHeader title="Compras" />
            <div className="grid grid-cols-3 gap-3 px-5 pt-3 pb-5 text-center">
              <div>
                <p className="text-[12px] text-muted">Total comprado</p>
                <p className="font-display text-lg font-bold tabular">{formatMoney(stats.totalWon, account?.currency, true)}</p>
              </div>
              <div>
                <p className="text-[12px] text-muted">Ticket promedio</p>
                <p className="font-display text-lg font-bold tabular">{formatMoney(stats.avgTicket, account?.currency, true)}</p>
              </div>
              <div>
                <p className="text-[12px] text-muted">Compras</p>
                <p className="font-display text-lg font-bold tabular">{stats.purchases}</p>
              </div>
            </div>
          </Card>

          {person.qualification?.length ? (
            <Card>
              <CardHeader title="Precalificación" description="Cada respuesta con la frase de donde salió" />
              <dl className="space-y-3 px-5 pt-3 pb-5 text-[13.5px]">
                {person.qualification.map((q) => (
                  <div key={q.key}>
                    <dt className="text-[11px] font-semibold text-muted uppercase">{q.key}</dt>
                    <dd className="font-medium">{q.answer}</dd>
                    <dd className="text-[12px] text-muted">«{q.quote}» · {q.source === "ai" ? "agente" : "asesor"}</dd>
                  </div>
                ))}
              </dl>
            </Card>
          ) : null}

          <Card>
            <CardHeader title="Contacto e identificadores" />
            {/* Conexión uniforme: una línea une los identificadores de la misma persona */}
            <ul className="mx-5 mt-3 mb-5 space-y-2 border-l-2 border-brand/30 pl-4 text-[13px]">
              {person.identifiers.map((i) => (
                <li key={i.id}>
                  <span className="text-muted">{IDENTIFIER_LABEL[i.type] ?? i.type}</span>
                  <p className="font-medium">{i.type === "PHONE" ? formatPhone(i.value) : i.value}</p>
                  <p className="text-[11px] text-muted">
                    Unión {i.method.toLowerCase()} · {timeAgo(i.createdAt)}
                  </p>
                </li>
              ))}
            </ul>
          </Card>

          <Card>
            <CardHeader title="Consentimientos" />
            <div className="space-y-1 px-5 pt-3 pb-5 text-[13px]">
              <p>Tratamiento de datos: {person.consentAt ? <b>autorizado {fullDate(person.consentAt)}</b> : <span className="text-warning">pendiente</span>}</p>
              <p>Promociones: {person.optedOutAt ? <span className="text-danger">dada de baja {fullDate(person.optedOutAt)}</span> : "activo"}</p>
            </div>
          </Card>
        </div>

        <div className="space-y-5">
          <Card>
            <CardHeader title="Oportunidades" />
            <div className="space-y-2 p-3">
              {opportunities.length ? (
                opportunities.map((o) => (
                  <div key={o.id} className="flex items-center gap-3 rounded-xl border border-border px-3 py-2.5">
                    <Trophy className={cn("size-4", o.stage?.kind === "WON" ? "text-success" : o.stage?.kind === "LOST" ? "text-danger" : "text-muted")} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13.5px] font-medium">{o.title}</p>
                      <p className="text-[12px] text-muted">
                        {o.stage?.name} · {timeAgo(o.stageEnteredAt)} {o.lostReason ? `· ${o.lostReason}` : ""}
                      </p>
                    </div>
                    <span className="font-semibold tabular">{formatMoney(o.value, account?.currency)}</span>
                  </div>
                ))
              ) : (
                <p className="px-2 py-4 text-sm text-muted">Sin oportunidades.</p>
              )}
            </div>
          </Card>

          <Card>
            <CardHeader title="Conversaciones" description="Por canal y por número, cada una con su resumen" />
            <div className="space-y-2 p-3">
              {conversations.map((c) => (
                <Link key={c.id} href={`/bandeja/${c.id}`} className="flex gap-3 rounded-xl border border-border px-3 py-2.5 transition hover:border-brand/30">
                  <ChannelIcon type={c.channel.type} className="mt-0.5" />
                  <div className="min-w-0 flex-1">
                    <p className="text-[13px] font-medium">
                      {c.channel.name} <span className="font-normal text-muted">· {timeAgo(c.lastMessageAt)}</span>
                    </p>
                    <p className="line-clamp-2 text-[12.5px] text-muted">{c.summary ?? c.lastMessagePreview}</p>
                  </div>
                  <Badge tone={c.status === "RESOLVED" ? "neutral" : c.status === "BOT" ? "info" : "brand"}>{c.status === "RESOLVED" ? "Resuelta" : c.status === "BOT" ? "IA" : "Abierta"}</Badge>
                </Link>
              ))}
            </div>
          </Card>

          <Card>
            <CardHeader
              title="Línea de tiempo"
              action={
                <select value={filter} onChange={(e) => setFilter(e.target.value)} className="rounded-md border border-border bg-surface px-2 py-1 text-[12px]">
                  <option value="all">Todo</option>
                  <option value="conversation">Mensajes</option>
                  <option value="opportunity">Etapas</option>
                  <option value="task">Seguimientos</option>
                  <option value="note">Notas</option>
                  <option value="identity">Identidad</option>
                </select>
              }
            />
            <div className="px-5 pt-3 pb-5">
              <div className="mb-4 flex gap-2">
                <Textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="Agregar una nota fija…" rows={1} className="min-h-10" />
                <Button variant="secondary" disabled={!note.trim()} onClick={() => mutations.addNote.mutate({ body: note, pinned: true }, { onSuccess: () => setNote("") })}>
                  Guardar
                </Button>
              </div>
              {/* Continuidad: una sola línea */}
              <ol className="relative space-y-4 border-l-2 border-border pl-5">
                {timeline
                  .filter((t) => filter === "all" || t.type === filter)
                  .map((t, i) => {
                    const Icon = TIMELINE_ICON[t.type];
                    return (
                      <li key={`${t.refId}-${i}`} className="relative">
                        <span className="absolute top-0.5 -left-[31px] grid size-5 place-items-center rounded-full border-2 border-surface bg-surface-2 text-muted">
                          <Icon className="size-3" />
                        </span>
                        <p className="text-[13.5px]">{t.title}</p>
                        <p className="text-[11.5px] text-muted">{fullDate(t.at)}</p>
                      </li>
                    );
                  })}
              </ol>
            </div>
          </Card>
        </div>
      </div>
      <NewOpportunityDialog open={creatingOpp} onOpenChange={setCreatingOpp} personId={personId} />
    </PageContainer>
  );
}

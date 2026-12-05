"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { Bot, ChevronDown, ExternalLink, Fingerprint, Megaphone, Plus, RefreshCw, Sparkles, StickyNote, Target, Trash2, Trophy, X, XCircle } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge, Switch, TagChip, Textarea, Tip } from "@/components/ui/primitives";
import { Popover } from "@/components/ui/overlays";
import { useActiveAccount, useSession } from "@/features/auth/store/session.store";
import { useContactMutations, useContactProfile, useTags } from "@/features/contacts/hooks/use-contacts";
import { IDENTIFIER_LABEL } from "@/features/contacts/types";
import { useMoveOpportunity, usePipelines } from "@/features/pipeline/hooks/use-pipeline";
import { CloseDealDialog } from "@/features/pipeline/components/close-deal-dialog";
import { formatMoney, formatPhone, timeAgo } from "@/lib/format";
import { cn } from "@/lib/utils";
import { botAtiende } from "../lib/resumen";
import { inboxService } from "../api/inbox.service";
import { inboxKeys, useConversationActions } from "../hooks/use-inbox";
import type { ConversationDetail } from "../types";
import { ChannelIcon } from "./channel-icon";
import { OcultarNotas } from "./filtro-de-notas";

/** Cada bloque en su propia tarjeta (región común); los vacíos no se muestran. */
function Block({ icon, title, action, children, defaultOpen = true }: { icon: ReactNode; title: string; action?: ReactNode; children: ReactNode; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className="rounded-xl border border-border bg-surface">
      <header className="flex items-center gap-2 px-3.5 py-2.5">
        <button onClick={() => setOpen((v) => !v)} className="flex flex-1 items-center gap-2 text-left text-[12.5px] font-semibold tracking-wide text-muted uppercase">
          <span className="text-foreground/70 [&_svg]:size-4">{icon}</span>
          {title}
          <ChevronDown className={cn("ml-auto size-4 transition", !open && "-rotate-90")} />
        </button>
        {action}
      </header>
      {open ? <div className="px-3.5 pb-3.5">{children}</div> : null}
    </section>
  );
}

/**
 * Barra lateral de la conversación. Primero el resumen y las etiquetas (posición serial):
 * es lo que el asesor necesita para responder sin leer todo el chat.
 */
export type ModoFicha = "columna" | "superpuesta" | "pantalla";

export function ContactSidebar({ conversation, modo = "columna", onCerrar }: { conversation: ConversationDetail; modo?: ModoFicha; onCerrar?: () => void }) {
  const account = useActiveAccount();
  const acc = useSession((s) => s.activeAccountId);
  const qc = useQueryClient();
  const { data: profile } = useContactProfile(conversation.personId);
  const { data: allTags } = useTags();
  const { data: pipelines } = usePipelines();
  const contact = useContactMutations(conversation.personId);
  const actions = useConversationActions(conversation.id);
  const move = useMoveOpportunity({});
  const [summarizing, setSummarizing] = useState(false);
  const [showIds, setShowIds] = useState(false);
  const [closing, setClosing] = useState<"WON" | "LOST" | null>(null);
  const [note, setNote] = useState("");

  const person = profile?.person;
  const opportunity = profile?.opportunities.find((o) => o.stage?.kind === "OPEN") ?? profile?.opportunities[0];
  const stages = pipelines?.find((p) => p.id === opportunity?.pipelineId)?.stages ?? [];
  const personTagIds = new Set(conversation.person.tags.map((t) => t.tag.id));
  const referral = conversation.referral;
  const readOnly = account?.role === "VIEWER";

  async function regenerate() {
    setSummarizing(true);
    try {
      await inboxService.summarize(conversation.id);
      qc.invalidateQueries({ queryKey: inboxKeys.detail(acc, conversation.id) });
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setSummarizing(false);
    }
  }

  function moveTo(stageId: string, extra?: { value?: number; lostReason?: string; lostNote?: string }) {
    if (!opportunity) return;
    move.mutate(
      { id: opportunity.id, stageId, ...extra },
      {
        onSuccess: () => {
          qc.invalidateQueries({ queryKey: ["contacts", acc] });
          setClosing(null);
          if (extra?.value) toast.success("Venta registrada 🎉", { description: "Se reportará a los anuncios cuando el pago quede confirmado." });
        },
      },
    );
  }

  return (
    <aside
      aria-label="Ficha del contacto"
      className={cn(
        "scroll-thin space-y-3 overflow-y-auto border-l border-border bg-background p-3",
        // Columna fija en pantallas anchas; panel sobre el chat en las medianas; pantalla completa en el celular.
        modo === "columna" && "w-[340px] shrink-0",
        modo === "superpuesta" && "absolute inset-y-0 right-0 z-30 w-[360px] max-w-full shadow-pop",
        modo === "pantalla" && "fixed inset-0 z-50 w-full border-l-0 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[env(safe-area-inset-bottom)]",
      )}
    >
      {modo !== "columna" ? (
        <div className="flex items-center justify-between">
          <h2 className="font-display text-base font-bold">Ficha</h2>
          <button type="button" onClick={onCerrar} aria-label="Cerrar ficha" className="grid size-8 place-items-center rounded-md text-muted hover:bg-surface-2 hover:text-foreground">
            <X className="size-4" />
          </button>
        </div>
      ) : null}
      {/* Resumen de la conversación */}
      <Block
        icon={<Sparkles className="text-brand" />}
        title="Resumen IA"
        action={
          <button onClick={regenerate} className="rounded p-1 text-muted hover:bg-surface-2 hover:text-foreground" aria-label="Regenerar resumen">
            <RefreshCw className={cn("size-3.5", summarizing && "animate-spin")} />
          </button>
        }
      >
        {conversation.summary ? (
          <p className="text-[13.5px] leading-relaxed text-foreground/90">{conversation.summary}</p>
        ) : (
          <p className="text-[13px] text-muted">El agente escribirá el resumen con los próximos mensajes.</p>
        )}
      </Block>

      {/* Etiquetas automáticas y manuales */}
      <Block
        icon={<Target />}
        title="Etiquetas"
        action={
          !readOnly ? (
            <Popover
              align="end"
              trigger={
                <button className="rounded p-1 text-muted hover:bg-surface-2 hover:text-foreground" aria-label="Agregar etiqueta">
                  <Plus className="size-3.5" />
                </button>
              }
              className="w-56 p-1.5"
            >
              {allTags
                ?.filter((t) => !personTagIds.has(t.id))
                .map((t) => (
                  <button key={t.id} onClick={() => contact.tag.mutate(t.id)} className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-surface-2">
                    <span className="size-2.5 rounded-full" style={{ background: t.color }} />
                    {t.name}
                  </button>
                ))}
            </Popover>
          ) : null
        }
      >
        <div className="flex flex-wrap gap-1.5">
          {conversation.person.tags.length ? (
            conversation.person.tags.map((t) => (
              <TagChip key={t.tag.id} name={t.tag.name} color={t.tag.color} ai={t.source === "AI"} onRemove={readOnly ? undefined : () => contact.untag.mutate(t.tag.id)} />
            ))
          ) : (
            <p className="text-[13px] text-muted">Sin etiquetas aún.</p>
          )}
        </div>
      </Block>

      {/* Origen y confianza */}
      <Block icon={<Megaphone />} title="Origen">
        {referral ? (
          <div className="flex gap-3">
            <div className="grid size-14 shrink-0 place-items-center overflow-hidden rounded-lg bg-surface-2">
              {referral.thumbnail_url ? <img src={referral.thumbnail_url} alt="" className="size-full object-cover" /> : <Megaphone className="size-5 text-muted" />}
            </div>
            <div className="min-w-0 text-[13px]">
              <p className="font-semibold">{referral.headline ?? "Anuncio de Meta"}</p>
              {referral.body ? <p className="line-clamp-2 text-muted">{referral.body}</p> : null}
              <div className="mt-1 flex flex-wrap gap-1">
                <Badge tone="success">Confianza alta</Badge>
                <Badge>Click-to-WhatsApp</Badge>
              </div>
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-2 text-[13px]">
            <ChannelIcon type={conversation.channel.type} />
            <span>
              Entró por <b>{conversation.channel.name}</b>
            </span>
            <Badge tone="warning" className="ml-auto">
              Sin anuncio
            </Badge>
          </div>
        )}
      </Block>

      {/* Oportunidad */}
      {opportunity ? (
        <Block icon={<Trophy />} title={account?.saleLabel ?? "Oportunidad"}>
          <div className="space-y-3">
            <div className="flex items-baseline justify-between">
              <span className="truncate text-[13.5px] font-semibold">{opportunity.title}</span>
              <span className="font-display text-base font-bold tabular">{formatMoney(opportunity.value, account?.currency)}</span>
            </div>
            <select
              value={opportunity.stageId}
              disabled={readOnly || opportunity.stage?.kind !== "OPEN"}
              onChange={(e) => {
                const st = stages.find((s) => s.id === e.target.value);
                if (st?.kind === "WON") setClosing("WON");
                else if (st?.kind === "LOST") setClosing("LOST");
                else moveTo(e.target.value);
              }}
              className="h-9 w-full rounded-lg border border-border bg-surface px-2 text-sm"
            >
              {stages.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} · {s.probability}%
                </option>
              ))}
            </select>
            <div className="flex items-center gap-2 text-[12px] text-muted">
              {person?.score != null ? (
                <span>
                  Puntaje <b className="text-foreground">{person.score}</b>/100
                </span>
              ) : null}
              <span>· {timeAgo(opportunity.stageEnteredAt)} en la etapa</span>
            </div>
            {opportunity.stage?.kind === "OPEN" && !readOnly ? (
              <div className="grid grid-cols-2 gap-2">
                <Button size="sm" variant="primary" onClick={() => setClosing("WON")}>
                  <Trophy /> Ganado
                </Button>
                <Button size="sm" variant="secondary" onClick={() => setClosing("LOST")}>
                  <XCircle /> Perdido
                </Button>
              </div>
            ) : opportunity.stage ? (
              <Badge tone={opportunity.stage.kind === "WON" ? "success" : "danger"}>{opportunity.stage.name}</Badge>
            ) : null}
          </div>
        </Block>
      ) : null}

      {/* Precalificación */}
      {person?.qualification?.length ? (
        <Block icon={<Target />} title="Precalificación">
          <dl className="space-y-2 text-[13px]">
            {person.qualification.map((q) => (
              <div key={q.key}>
                <dt className="text-[11px] font-semibold text-muted uppercase">{q.key}</dt>
                <dd>
                  {q.answer} <span className="text-muted">· «{q.quote}»</span>
                </dd>
              </div>
            ))}
          </dl>
        </Block>
      ) : null}

      {/* Identidad */}
      <Block icon={<Fingerprint />} title="Identidad">
        <div className="space-y-2 text-[13px]">
          {conversation.otherChannels.length ? (
            <p className="rounded-lg bg-info/10 px-2.5 py-2 text-info">Ya escribió antes a otro número de la cuenta: {conversation.otherChannels.map((c) => c.name).join(", ")}.</p>
          ) : null}
          {person?.suggestions.length ? (
            <div className="rounded-lg bg-warning/10 px-2.5 py-2 text-warning">
              <p>Unión sugerida por confirmar.</p>
              <div className="mt-1.5 flex gap-2">
                <Button size="sm" variant="secondary" onClick={() => contact.resolveSuggestion.mutate({ id: person.suggestions[0].id, accept: true })}>
                  Unir
                </Button>
                <Button size="sm" variant="ghost" onClick={() => contact.resolveSuggestion.mutate({ id: person.suggestions[0].id, accept: false })}>
                  No es la misma
                </Button>
              </div>
            </div>
          ) : null}
          <p>
            <span className="text-muted">Teléfono:</span> {formatPhone(conversation.person.identifiers.find((i) => i.type === "PHONE")?.value) || "—"}
          </p>
          <button onClick={() => setShowIds((v) => !v)} className="block text-[12px] font-medium text-brand hover:underline">
            {showIds ? "Ocultar identificadores" : "Ver identificadores"}
          </button>
          {showIds ? (
            <ul className="space-y-1 border-l-2 border-border pl-3">
              {(person?.identifiers ?? []).map((i) => (
                <li key={i.id} className="text-[12px]">
                  <span className="text-muted">{IDENTIFIER_LABEL[i.type] ?? i.type}:</span> <span className="font-mono">{i.type === "PHONE" ? formatPhone(i.value) : i.value}</span>
                  <span className="text-muted"> · {i.method.toLowerCase()}</span>
                </li>
              ))}
            </ul>
          ) : null}
          <Link href={`/contactos/${conversation.personId}`} className="flex items-center gap-1 pt-1 text-[12px] font-medium text-foreground/80 hover:text-brand">
            Abrir hoja de vida <ExternalLink className="size-3" />
          </Link>
        </div>
      </Block>

      {/* Agente de IA (al final, junto a notas: posición serial) */}
      <Block icon={<Bot />} title="Agente de IA">
        <div className="flex items-center justify-between gap-3 text-[13px]">
          <div>
            <p className="font-medium">{botAtiende(conversation) ? "Atendiendo" : conversation.aiState === "HANDED_OFF" ? "Entregada a un asesor" : "En pausa"}</p>
            <p className="text-[12px] text-muted">Se pausa sola cuando un asesor responde.</p>
          </div>
          <Switch checked={botAtiende(conversation)} onCheckedChange={(v) => actions.setAi.mutate(v)} disabled={readOnly} label="Agente de IA en esta conversación" />
        </div>
        {conversation.aiState === "HANDED_OFF" && !readOnly ? (
          <Button size="sm" className="mt-2 w-full" loading={actions.setAi.isPending} onClick={() => actions.setAi.mutate(true)}>
            Devolver a la IA
          </Button>
        ) : null}
      </Block>

      {/* Notas fijas */}
      <Block icon={<StickyNote />} title="Notas">
        <div className="space-y-2">
          {person?.notes.map((n) => (
            <div key={n.id} className="group relative rounded-lg bg-note px-2.5 py-2 text-[13px]">
              <span className={readOnly ? "" : "block pr-6"}>{n.body}</span>
              <p className="mt-0.5 text-[11px] text-muted">{timeAgo(n.createdAt)}</p>
              {!readOnly ? (
                <Tip content="Quitar nota">
                  <button
                    type="button"
                    className="absolute right-1.5 top-1.5 grid size-6 place-items-center rounded-md text-muted transition-colors hover:bg-black/5 hover:text-danger focus-visible:outline-2"
                    aria-label={`Quitar la nota: ${n.body.slice(0, 40)}`}
                    disabled={contact.removeNote.isPending}
                    onClick={() => contact.removeNote.mutate({ noteId: n.id, conversationId: conversation.id })}
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                </Tip>
              ) : null}
            </div>
          ))}
          {!readOnly ? (
            <div className="flex gap-2">
              <Textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="Nota fija sobre el cliente…" className="min-h-10 text-[13px]" rows={1} />
              <Button
                size="icon-sm"
                variant="secondary"
                disabled={!note.trim()}
                onClick={() => contact.addNote.mutate({ body: note, pinned: true, conversationId: conversation.id }, { onSuccess: () => setNote("") })}
                aria-label="Guardar nota"
              >
                <Plus />
              </Button>
            </div>
          ) : null}
        </div>
        <OcultarNotas />
      </Block>

      {closing && opportunity ? (
        <CloseDealDialog
          open
          onOpenChange={(v) => !v && setClosing(null)}
          kind={closing}
          initialValue={opportunity.value}
          loading={move.isPending}
          onConfirm={(v) => {
            const target = stages.find((s) => s.kind === closing);
            if (target) moveTo(target.id, v);
          }}
        />
      ) : null}
    </aside>
  );
}

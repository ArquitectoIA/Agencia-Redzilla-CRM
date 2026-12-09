"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { AlertTriangle, Bot, ChevronDown, ExternalLink, Image as ImageIcon, Megaphone, Plus, RefreshCw, Sparkles, Target, Trash2, Trophy, X, XCircle } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Avatar, Badge, Switch, Textarea, Tip } from "@/components/ui/primitives";
import { useActiveAccount, useSession } from "@/features/auth/store/session.store";
import { useContactMutations, useContactProfile } from "@/features/contacts/hooks/use-contacts";
import { IDENTIFIER_LABEL } from "@/features/contacts/types";
import { useMoveOpportunity, usePipelines } from "@/features/pipeline/hooks/use-pipeline";
import { CloseDealDialog } from "@/features/pipeline/components/close-deal-dialog";
import { formatMoney, formatPhone, timeAgo } from "@/lib/format";
import { cn } from "@/lib/utils";
import { erroresDeLaConversacion } from "../lib/errores";
import { botAtiende } from "../lib/resumen";
import { inboxService } from "../api/inbox.service";
import { inboxKeys, useConversationActions, useMessages } from "../hooks/use-inbox";
import type { ConversationDetail } from "../types";
import { ChannelIcon } from "./channel-icon";
import { FichaHistorial } from "./ficha-historial";

const CLAVE_PLEGADO = "redzy.ficha.abierto.";

/** Si la persona dejó este bloque abierto o cerrado la última vez (por navegador). Sin dato, el valor por defecto. */
function recordarAbierto(id: string, porDefecto: boolean): boolean {
  try {
    const guardado = window.localStorage.getItem(CLAVE_PLEGADO + id);
    return guardado === null ? porDefecto : guardado === "1";
  } catch {
    return porDefecto;
  }
}

/** Cada bloque en su propia tarjeta, con el mismo título, icono y espacio; se pliega y recuerda cómo se dejó. */
function Block({ id, icon, title, action, children, tone, defaultOpen = true, recordar = true }: { id: string; icon: ReactNode; title: string; action?: ReactNode; children: ReactNode; tone?: "danger"; defaultOpen?: boolean; recordar?: boolean }) {
  // Lo urgente (errores, el interruptor de la IA) se puede plegar un rato, pero nunca queda oculto «para siempre»: vuelve abierto.
  const [open, setOpen] = useState(() => (recordar ? recordarAbierto(id, defaultOpen) : defaultOpen));
  function alternar() {
    const siguiente = !open;
    setOpen(siguiente);
    if (!recordar) return;
    try {
      window.localStorage.setItem(CLAVE_PLEGADO + id, siguiente ? "1" : "0");
    } catch {
      /* sin almacenamiento: el bloque se pliega igual, solo que no se recuerda */
    }
  }
  return (
    <section className={cn("rounded-xl border bg-surface", tone === "danger" ? "border-danger/40 bg-danger/5" : "border-border")}>
      <header className="flex items-center gap-2 px-3.5 py-2.5">
        <button onClick={alternar} aria-expanded={open} className={cn("flex flex-1 items-center gap-2 text-left text-[12.5px] font-semibold tracking-wide uppercase", tone === "danger" ? "text-danger" : "text-muted")}>
          <span className={cn("[&_svg]:size-4", tone === "danger" ? "text-danger" : "text-foreground/70")}>{icon}</span>
          {title}
          <ChevronDown className={cn("ml-auto size-4 transition", !open && "-rotate-90")} />
        </button>
        {action}
      </header>
      {open ? <div className="px-3.5 pb-3.5">{children}</div> : null}
    </section>
  );
}

/** Un apartado dentro de un bloque que junta varios (por ejemplo, Precalificación dentro de lo comercial). */
function Apartado({ titulo, children }: { titulo?: string; children: ReactNode }) {
  return (
    <div className="border-t border-border pt-3 first:border-t-0 first:pt-0">
      {titulo ? <h3 className="mb-2 text-[11px] font-semibold tracking-wide text-muted uppercase">{titulo}</h3> : null}
      {children}
    </div>
  );
}

/**
 * Barra lateral de la conversación, de arriba abajo: quién es, el agente de IA con su resumen, de dónde llegó,
 * lo compartido en el chat, lo comercial con las notas y, al final, los errores (solo si los hay).
 */
export type ModoFicha = "columna" | "superpuesta" | "pantalla";

export function ContactSidebar({ conversation, modo = "columna", onCerrar }: { conversation: ConversationDetail; modo?: ModoFicha; onCerrar?: () => void }) {
  const account = useActiveAccount();
  const acc = useSession((s) => s.activeAccountId);
  const qc = useQueryClient();
  const { data: profile } = useContactProfile(conversation.personId);
  const { data: mensajes, isPending: cargandoMensajes, isError: falloMensajes } = useMessages(conversation.id);
  const errores = erroresDeLaConversacion(mensajes ?? []);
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
  const referral = conversation.referral;
  const readOnly = account?.role === "VIEWER";
  const telefono = formatPhone(conversation.person.identifiers.find((i) => i.type === "PHONE")?.value) || "—";
  const nombre = conversation.person.name?.trim() || (telefono !== "—" ? telefono : "Sin nombre");
  // Los errores solo ocupan sitio cuando hay algo que decir: errores reales, o no haber podido leer los mensajes para saberlo.
  const hayAvisoDeErrores = errores.length > 0 || (falloMensajes && !cargandoMensajes);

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

      {/* Identidad: quién es, siempre a la vista (no se pliega) */}
      <section aria-label="Identidad" className="rounded-xl border border-border bg-surface p-3.5">
        <div className="flex items-center gap-3">
          <Avatar name={nombre} src={conversation.person.avatarUrl} size={44} />
          <div className="min-w-0">
            <p className="truncate font-display text-[15px] font-bold">{nombre}</p>
            <p className="flex items-center gap-1.5 text-[12.5px] text-muted">
              <ChannelIcon type={conversation.channel.type} />
              <span className="truncate">{telefono}</span>
            </p>
          </div>
        </div>
        <div className="mt-3 space-y-2 text-[13px]">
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
          <div className="flex items-center justify-between gap-2">
            <button onClick={() => setShowIds((v) => !v)} className="text-[12px] font-medium text-brand hover:underline">
              {showIds ? "Ocultar identificadores" : "Ver identificadores"}
            </button>
            <Link href={`/contactos/${conversation.personId}`} className="flex items-center gap-1 text-[12px] font-medium text-foreground/80 hover:text-brand">
              Abrir hoja de vida <ExternalLink className="size-3" />
            </Link>
          </div>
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
        </div>
      </section>

      {/* Agente de IA y su resumen, juntos: es lo que el asesor mira antes de responder */}
      <Block id="ia" recordar={false} icon={<Bot />} title="Agente IA y resumen">
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-3 text-[13px]">
            <div>
              <p className="font-medium">{botAtiende(conversation) ? "Atendiendo" : conversation.aiState === "HANDED_OFF" ? "Entregada a un asesor" : "En pausa"}</p>
              <p className="text-[12px] text-muted">Se pausa sola cuando un asesor responde.</p>
            </div>
            <Switch checked={botAtiende(conversation)} onCheckedChange={(v) => actions.setAi.mutate(v)} disabled={readOnly} label="Agente de IA en esta conversación" />
          </div>
          {conversation.aiState === "HANDED_OFF" && !readOnly ? (
            <Button size="sm" className="w-full" loading={actions.setAi.isPending} onClick={() => actions.setAi.mutate(true)}>
              Devolver a la IA
            </Button>
          ) : null}
          <Apartado titulo="Resumen IA">
            <div className="flex items-start gap-2">
              <Sparkles className="mt-0.5 size-4 shrink-0 text-brand" />
              {conversation.summary ? (
                <p className="flex-1 text-[13.5px] leading-relaxed text-foreground/90">{conversation.summary}</p>
              ) : (
                <p className="flex-1 text-[13px] text-muted">El agente escribirá el resumen con los próximos mensajes.</p>
              )}
              <button onClick={regenerate} className="rounded p-1 text-muted hover:bg-surface-2 hover:text-foreground" aria-label="Regenerar resumen">
                <RefreshCw className={cn("size-3.5", summarizing && "animate-spin")} />
              </button>
            </div>
          </Apartado>
        </div>
      </Block>

      {/* Origen y confianza */}
      <Block id="origen" icon={<Megaphone />} title="Origen">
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

      {/* Lo compartido en el chat */}
      <Block id="medios" icon={<ImageIcon />} title="Medios y archivos">
        <FichaHistorial conversationId={conversation.id} mensajes={mensajes ?? []} cargando={cargandoMensajes} fallo={falloMensajes} />
      </Block>

      {/* Lo comercial: oportunidad, precalificación y notas, en una sola tarjeta */}
      <Block id="comercial" icon={<Trophy />} title={`${account?.saleLabel ?? "Oportunidad"} y notas`}>
        <div className="space-y-3">
          {opportunity ? (
            <Apartado>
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
            </Apartado>
          ) : null}

          {person?.qualification?.length ? (
            <Apartado titulo="Precalificación">
              <dl className="space-y-2 text-[13px]">
                {person.qualification.map((q) => (
                  <div key={q.key}>
                    <dt className="flex items-center gap-1 text-[11px] font-semibold text-muted uppercase">
                      <Target className="size-3" /> {q.key}
                    </dt>
                    <dd>
                      {q.answer} <span className="text-muted">· «{q.quote}»</span>
                    </dd>
                  </div>
                ))}
              </dl>
            </Apartado>
          ) : null}

          <Apartado titulo="Notas">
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
          </Apartado>
        </div>
      </Block>

      {/* Errores de esta conversación: lo enviado que falló y lo recibido que WhatsApp no entregó. Al final y en rojo, solo si los hay; la lista tiene altura fija (unos 3 errores) y se baja con scroll. */}
      {hayAvisoDeErrores ? (
        <Block id="errores" tone="danger" recordar={false} icon={<AlertTriangle />} title="Errores recientes">
          {errores.length === 0 ? (
            <p className="text-[13px] text-muted">No se pudieron cargar los mensajes</p>
          ) : (
            // tabIndex: con teclado también se puede bajar por la lista cuando hay más de los que caben.
            <ul data-testid="lista-de-errores" tabIndex={0} aria-label="Lista de errores" className="scroll-thin max-h-72 space-y-2.5 overflow-y-auto pr-1 focus-visible:outline-2">
              {errores.map((e) => (
                <li key={e.id} className="text-[13px] leading-snug">
                  <p className="flex items-baseline justify-between gap-2">
                    <span className="font-semibold text-danger">{e.titulo}</span>
                    <span className="shrink-0 text-[11px] text-muted tabular">{timeAgo(e.createdAt)}</span>
                  </p>
                  <p className="mt-0.5 break-words text-foreground/80">{e.detalle}</p>
                </li>
              ))}
            </ul>
          )}
        </Block>
      ) : null}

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

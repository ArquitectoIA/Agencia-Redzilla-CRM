"use client";

import Link from "next/link";
import { Fragment, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowLeft, Bot, CheckCircle2, Clock, PanelRightClose, PanelRightOpen, RotateCcw, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Avatar, Badge, Skeleton } from "@/components/ui/primitives";
import { DropdownContent, DropdownItem, DropdownLabel, DropdownMenu, DropdownTrigger } from "@/components/ui/overlays";
import { useActiveAccount, useSession } from "@/features/auth/store/session.store";
import { useCloseConversationNotices } from "@/features/push";
import { PRESENCE_COLOR, useMemberMap, useMembers } from "@/features/team";
import { useVista } from "@/features/shell/store/vista.store";
import { dayLabel, formatPhone } from "@/lib/format";
import { ANCHO, useMediaQuery } from "@/lib/use-media";
import { useConversation, useConversationActions, useMessages } from "../hooks/use-inbox";
import { ChannelIcon, CHANNEL_META } from "./channel-icon";
import { Composer } from "./composer";
import { ContactSidebar, type ModoFicha } from "./contact-sidebar";
import { MessageBubble } from "./message-bubble";
import { NextActionBar } from "./next-action-bar";
import { WindowCountdown } from "./window-countdown";

export function ChatPanel({ conversationId, volverHref = "/bandeja" }: { conversationId: string; volverHref?: string }) {
  const { data: conversation, isPending } = useConversation(conversationId);
  const { data: messages } = useMessages(conversationId);
  const actions = useConversationActions(conversationId);
  const account = useActiveAccount();
  const me = useSession((s) => s.user);
  const members = useMemberMap();
  const { data: team } = useMembers();
  const scrollRef = useRef<HTMLDivElement>(null);
  const markRead = actions.markRead.mutate;

  // La ficha: columna fija en pantallas anchas (abierta por defecto solo si son amplias y la persona puede recordarlo),
  // panel sobre el chat en las medianas y pantalla completa en el celular. Cambiar de chat la cierra en esos dos últimos.
  const hayColumna = useMediaQuery(ANCHO.columna);
  const esAmplio = useMediaQuery(ANCHO.amplio);
  const hayEscritorio = useMediaQuery(ANCHO.escritorio);
  const fichaPreferida = useVista((s) => s.ficha);
  const setFichaPreferida = useVista((s) => s.setFicha);
  const [fichaTemporal, setFichaTemporal] = useState(false);
  const fichaEnColumna = fichaPreferida ?? esAmplio;
  const fichaAbierta = hayColumna ? fichaEnColumna : fichaTemporal;
  const modoFicha: ModoFicha = hayColumna ? "columna" : hayEscritorio ? "superpuesta" : "pantalla";
  const alternarFicha = () => (hayColumna ? setFichaPreferida(!fichaEnColumna) : setFichaTemporal((v) => !v));
  const cerrarFicha = () => (hayColumna ? setFichaPreferida(false) : setFichaTemporal(false));
  useEffect(() => {
    if (!fichaAbierta || hayColumna) return;
    const alTeclear = (e: KeyboardEvent) => e.key === "Escape" && setFichaTemporal(false);
    window.addEventListener("keydown", alTeclear);
    return () => window.removeEventListener("keydown", alTeclear);
  }, [fichaAbierta, hayColumna]);

  // Al abrir una conversación queda leída para mí (también quita el punto de «marcada como no leída»); y si llegan
  // mensajes con ella abierta, se leen al llegar. Marcarla como no leída desde la lista no la vuelve a leer sola.
  const abierta = conversation?.id;
  const pendientes = conversation?.unreadCount ?? 0;
  useEffect(() => {
    if (abierta) markRead();
  }, [abierta, markRead]);
  useEffect(() => {
    if (pendientes > 0) markRead();
  }, [pendientes, markRead]);
  // Y se cierran sus avisos del dispositivo, también cuando llega otro mensaje con la conversación abierta.
  useCloseConversationNotices(abierta, pendientes);

  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages?.length, conversationId]);

  if (isPending || !conversation) {
    return (
      <div className="flex flex-1 flex-col">
        <div className="flex h-16 items-center gap-3 border-b border-border px-4">
          <Skeleton className="size-10 rounded-full" />
          <Skeleton className="h-4 w-40" />
        </div>
        <div className="chat-pattern flex-1" />
      </div>
    );
  }

  const assignee = conversation.assigneeId ? members.get(conversation.assigneeId) : undefined;
  const phone = conversation.person.identifiers.find((i) => i.type === "PHONE")?.value;
  const readOnly = account?.role === "VIEWER";
  const canAssignOthers = account && ["OWNER", "ADMIN", "MANAGER"].includes(account.role);
  const overdue = conversation.slaDueAt && new Date(conversation.slaDueAt) < new Date();
  // «WhatsApp · WhatsApp Ventas» repite la plataforma: si el nombre de la cuenta ya la dice, no se repite.
  const plataforma = CHANNEL_META[conversation.channel.type].label;
  const cuenta = conversation.channel.name.toLowerCase().startsWith(plataforma.toLowerCase()) ? conversation.channel.name : `${plataforma} · ${conversation.channel.name}`;
  const detalleCuenta = `${cuenta}${phone ? ` · ${formatPhone(phone)}` : ""}`;

  return (
    <div className="relative flex min-w-0 flex-1">
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-16 shrink-0 items-center gap-1.5 border-b border-border bg-surface px-2 sm:gap-3 sm:px-3 md:px-4">
          <Link href={volverHref} className="rounded-md p-1.5 text-muted hover:bg-surface-2 md:hidden" aria-label="Volver">
            <ArrowLeft className="size-5" />
          </Link>
          <Avatar name={conversation.person.name} size={40} />
          <div className="min-w-0 flex-1">
            <Link href={`/contactos/${conversation.personId}`} title={conversation.person.name ?? undefined} className="block truncate font-semibold hover:underline">
              {conversation.person.name ?? "Sin nombre"}
            </Link>
            <p title={detalleCuenta} className="flex items-center gap-1.5 text-[12px] text-muted">
              <ChannelIcon type={conversation.channel.type} className="size-3.5 shrink-0" />
              <span className="truncate">{detalleCuenta}</span>
            </p>
          </div>
          <div className="hidden items-center gap-2 min-[1700px]:flex">
            {overdue ? (
              <Badge tone="danger">
                <Clock /> SLA vencido
              </Badge>
            ) : conversation.slaDueAt ? (
              <Badge tone="warning">
                <Clock /> Responder antes de {new Date(conversation.slaDueAt).toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit" })}
              </Badge>
            ) : null}
            {conversation.status === "BOT" ? (
              <Badge tone="info">
                <Bot /> IA atendiendo
              </Badge>
            ) : null}
            <WindowCountdown window={conversation.window} />
          </div>
          <Button
            size="sm"
            variant={fichaAbierta ? "subtle" : "ghost"}
            onClick={alternarFicha}
            aria-pressed={fichaAbierta}
            aria-label={fichaAbierta ? "Ocultar ficha" : "Ver ficha"}
            title={fichaAbierta ? "Ocultar ficha" : "Ver ficha del contacto"}
          >
            {fichaAbierta && hayColumna ? <PanelRightClose /> : <PanelRightOpen />}
            <span className="hidden min-[1536px]:inline">Ficha</span>
          </Button>
          {!readOnly ? (
            <DropdownMenu>
              <DropdownTrigger asChild>
                <Button size="sm" variant="secondary" className="max-w-40" aria-label={assignee ? `Asignada a ${assignee.name}` : "Asignar"} title={assignee ? `Asignada a ${assignee.name}` : "Asignar conversación"}>
                  {assignee ? <Avatar name={assignee.name} size={20} /> : <UserPlus />}
                  <span className="hidden truncate min-[1536px]:inline">{assignee ? assignee.name.split(" ")[0] : "Asignar"}</span>
                </Button>
              </DropdownTrigger>
              <DropdownContent align="end">
                <DropdownLabel>Asignar a</DropdownLabel>
                {me ? <DropdownItem onSelect={() => actions.assign.mutate(me.id)}>Tomarla yo</DropdownItem> : null}
                {canAssignOthers
                  ? team?.members
                      .filter((m) => ["ADVISOR", "MANAGER"].includes(m.role) && m.userId !== me?.id)
                      .map((m) => (
                        <DropdownItem key={m.userId} onSelect={() => actions.assign.mutate(m.userId)}>
                          <span className="size-2 rounded-full" style={{ background: PRESENCE_COLOR[m.presence] }} />
                          {m.name}
                          <span className="ml-auto text-[11px] text-muted">{m.attentionScore}</span>
                        </DropdownItem>
                      ))
                  : null}
                {canAssignOthers && conversation.assigneeId ? <DropdownItem onSelect={() => actions.assign.mutate(null)}>Quitar asignación</DropdownItem> : null}
              </DropdownContent>
            </DropdownMenu>
          ) : null}
          {!readOnly ? (
            conversation.status === "RESOLVED" ? (
              <Button size="sm" variant="ghost" onClick={() => actions.setStatus.mutate("OPEN")}>
                <RotateCcw /> <span className="hidden sm:inline">Reabrir</span>
              </Button>
            ) : (
              <Button size="sm" variant="primary" onClick={() => actions.setStatus.mutate("RESOLVED")}>
                <CheckCircle2 /> <span className="hidden sm:inline">Resolver</span>
              </Button>
            )
          ) : null}
        </header>

        {/* En pantallas medianas el estado (SLA, IA, ventana) baja a su propia franja */}
        <div className="flex items-center gap-2 border-b border-border bg-surface px-4 py-1.5 min-[1700px]:hidden empty:hidden">
          {overdue ? (
            <Badge tone="danger">
              <Clock /> SLA vencido
            </Badge>
          ) : conversation.slaDueAt ? (
            <Badge tone="warning">
              <Clock /> Responder antes de {new Date(conversation.slaDueAt).toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit" })}
            </Badge>
          ) : null}
          {conversation.status === "BOT" ? (
            <Badge tone="info">
              <Bot /> IA atendiendo
            </Badge>
          ) : null}
          <WindowCountdown window={conversation.window} />
        </div>
        {!readOnly && conversation.status !== "RESOLVED" ? <NextActionBar conversationId={conversation.id} personId={conversation.personId} /> : null}

        <div ref={scrollRef} className="chat-pattern scroll-thin flex-1 space-y-1.5 overflow-y-auto px-4 py-4 md:px-8">
          {messages?.map((m, i) => {
            const prev = messages[i - 1];
            const newDay = !prev || new Date(prev.createdAt).toDateString() !== new Date(m.createdAt).toDateString();
            return (
              <Fragment key={m.id}>
                {newDay ? (
                  <div className="sticky top-0 z-10 my-3 flex justify-center">
                    <span className="rounded-full bg-surface/90 px-3 py-1 text-[11px] font-medium text-muted capitalize shadow-card backdrop-blur">{dayLabel(m.createdAt)}</span>
                  </div>
                ) : null}
                <MessageBubble m={m} authorName={m.senderUserId ? members.get(m.senderUserId)?.name : undefined} />
              </Fragment>
            );
          })}
        </div>

        <Composer conversation={conversation} readOnly={readOnly} />
      </div>
      {fichaAbierta ? (
        <>
          {modoFicha === "superpuesta" ? <div aria-hidden onClick={cerrarFicha} className="absolute inset-0 z-20 bg-black/25" /> : null}
          <ContactSidebar conversation={conversation} modo={modoFicha} onCerrar={cerrarFicha} />
        </>
      ) : null}
    </div>
  );
}

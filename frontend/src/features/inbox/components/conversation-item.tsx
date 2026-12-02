"use client";

import Link from "next/link";
import { AlertCircle, Bot, Check, CheckCheck, Clock, UserCheck } from "lucide-react";
import { autorDelUltimo, ETIQUETA_DE_PALOMITAS, palomitasDelUltimo, textoDeVistaPrevia } from "../lib/resumen";
import { Avatar } from "@/components/ui/primitives";
import { chatTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { ChannelIcon } from "./channel-icon";
import type { ConversationListItem } from "../types";

export function ConversationItem({ c, active, assigneeName, consulta }: { c: ConversationListItem; active: boolean; assigneeName?: string; consulta?: string }) {
  const overdue = c.slaDueAt && new Date(c.slaDueAt) < new Date() && c.status === "OPEN";
  const unread = c.unreadCount > 0;
  const palomitas = palomitasDelUltimo(c.lastMessage);
  const autor = autorDelUltimo(c.lastMessage);
  return (
    <Link
      // El enlace conserva la vista y los filtros de la lista: abrir un chat no los cambia.
      href={consulta ? `/bandeja/${c.id}?${consulta}` : `/bandeja/${c.id}`}
      aria-current={active ? "true" : undefined}
      className={cn(
        "group relative flex gap-3 border-b border-border/60 px-4 py-3 transition hover:bg-surface-2/70",
        active && "bg-brand-soft hover:bg-brand-soft",
      )}
    >
      {active ? <span className="absolute inset-y-0 left-0 w-[3px] bg-brand" /> : null}
      <div className="relative">
        <Avatar name={c.person.name} src={c.person.avatarUrl} size={44} />
        <span className="absolute -right-1 -bottom-1">
          <ChannelIcon type={c.channel.type} badge className="size-3" />
        </span>
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-2">
          <span className={cn("truncate text-[14px] text-foreground", unread ? "font-semibold" : "font-medium")}>{c.person.name ?? "Sin nombre"}</span>
          <span className={cn("ml-auto shrink-0 text-[11px] tabular", unread ? "font-semibold text-brand" : "text-muted")}>{chatTime(c.lastMessageAt)}</span>
        </div>
        <div className="mt-0.5 flex items-center gap-2">
          {palomitas ? (
            <span role="img" aria-label={ETIQUETA_DE_PALOMITAS[palomitas]} className={cn("shrink-0", palomitas === "leido" ? "text-info" : palomitas === "fallido" ? "text-danger" : "text-muted")}>
              {palomitas === "fallido" ? <AlertCircle className="size-3.5" /> : palomitas === "pendiente" ? <Clock className="size-3.5" /> : palomitas === "enviado" ? <Check className="size-3.5" /> : <CheckCheck className="size-3.5" />}
            </span>
          ) : null}
          <p className={cn("line-clamp-1 flex-1 text-[13px]", unread ? "text-foreground/90" : "text-muted")}>
            {autor ? <span className="font-medium">{autor}: </span> : null}
            {textoDeVistaPrevia(c.lastMessagePreview) || "—"}
          </p>
          {unread ? <span className="grid h-5 min-w-5 place-items-center rounded-full bg-brand px-1.5 text-[11px] font-bold text-white tabular">{c.unreadCount}</span> : null}
        </div>
        <div className="mt-1.5 flex items-center gap-1.5 text-[11px] text-muted">
          {overdue ? (
            <span className="inline-flex items-center gap-1 rounded bg-danger/10 px-1.5 py-0.5 font-medium text-danger">
              <Clock className="size-3" /> Vencida
            </span>
          ) : null}
          {c.status === "BOT" ? (
            <span className="inline-flex items-center gap-1 rounded bg-info/10 px-1.5 py-0.5 font-medium text-info">
              <Bot className="size-3" /> IA atendiendo
            </span>
          ) : null}
          {c.person.tags.slice(0, 2).map((t) => (
            <span key={t.tag.id} className="truncate rounded px-1.5 py-0.5" style={{ background: `${t.tag.color}18`, color: t.tag.color }}>
              {t.tag.name}
            </span>
          ))}
          {assigneeName ? (
            <span className="ml-auto inline-flex shrink-0 items-center gap-1">
              <UserCheck className="size-3" /> {assigneeName.split(" ")[0]}
            </span>
          ) : null}
        </div>
      </div>
    </Link>
  );
}

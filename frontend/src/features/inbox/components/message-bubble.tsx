import { AlertCircle, Bot, Check, CheckCheck, Clock, StickyNote } from "lucide-react";
import { format } from "date-fns";
import { cn } from "@/lib/utils";
import type { Message } from "../types";

function StatusIcon({ status }: { status: Message["status"] }) {
  // Estado visible de cada mensaje (enviado, entregado, leído, fallido).
  if (status === "PENDING") return <Clock className="size-3.5 text-muted" aria-label="Enviando" />;
  if (status === "SENT") return <Check className="size-3.5 text-muted" aria-label="Enviado" />;
  if (status === "DELIVERED") return <CheckCheck className="size-3.5 text-muted" aria-label="Entregado" />;
  if (status === "READ") return <CheckCheck className="size-3.5 text-info" aria-label="Leído" />;
  if (status === "FAILED") return <AlertCircle className="size-3.5 text-danger" aria-label="Falló" />;
  return null;
}

export function MessageBubble({ m, authorName }: { m: Message; authorName?: string }) {
  const time = format(new Date(m.createdAt), "HH:mm");

  if (m.type === "NOTE") {
    return (
      <div className="mx-auto my-2 w-full max-w-[560px] animate-fade-in rounded-xl border border-note-border/70 bg-note px-3.5 py-2.5 text-[13px] shadow-card">
        <div className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold text-warning">
          {m.senderType === "AI" ? <Bot className="size-3.5" /> : <StickyNote className="size-3.5" />}
          {m.senderType === "AI" ? "Nota del agente de IA" : m.senderType === "SYSTEM" ? "Nota del sistema" : `Nota interna · ${authorName ?? "Equipo"}`}
          <span className="ml-auto font-normal text-muted">{time}</span>
        </div>
        <p className="whitespace-pre-wrap text-foreground/90">{m.body}</p>
      </div>
    );
  }

  const inbound = m.direction === "INBOUND";
  return (
    <div className={cn("flex animate-slide-up", inbound ? "justify-start" : "justify-end")}>
      <div
        className={cn(
          "relative max-w-[78%] rounded-2xl px-3.5 py-2 text-[14px] leading-relaxed shadow-card",
          inbound ? "rounded-tl-md bg-bubble-in" : "rounded-tr-md bg-bubble-out",
          m.status === "FAILED" && "ring-1 ring-danger/40",
          m.optimistic && "opacity-80",
        )}
      >
        {!inbound && m.senderType !== "USER" ? (
          <p className="mb-0.5 flex items-center gap-1 text-[11px] font-semibold text-brand">
            <Bot className="size-3" /> {m.senderType === "AI" ? "Agente de IA" : "Automatización"}
          </p>
        ) : null}
        {m.type === "TEMPLATE" ? <p className="mb-0.5 text-[11px] font-semibold text-muted">Plantilla · {m.templateName}</p> : null}
        <p className="whitespace-pre-wrap break-words">{m.body}</p>
        <div className="mt-0.5 flex items-center justify-end gap-1 text-[10.5px] text-muted">
          {m.aiModel ? <span className="mr-1 opacity-70">{m.aiModel}</span> : null}
          {time}
          {!inbound ? <StatusIcon status={m.status} /> : null}
        </div>
        {m.status === "FAILED" && m.error ? <p className="mt-1 text-[11px] text-danger">{m.error}</p> : null}
      </div>
    </div>
  );
}

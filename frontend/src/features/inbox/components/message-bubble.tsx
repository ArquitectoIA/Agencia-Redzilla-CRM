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

const ETIQUETA_DE_ARCHIVO: Partial<Record<Message["type"], string>> = { IMAGE: "📷 Imagen", AUDIO: "🎤 Audio", VIDEO: "🎬 Video", DOCUMENT: "📄 Documento" };

/**
 * Lo que dice la burbuja según el tipo. Los archivos (imágenes, audio, video, documentos) y los stickers todavía no se
 * muestran aquí: se avisa qué llegó en vez de dejar la burbuja vacía. Stickers y reacciones se ven, no se envían.
 */
function Contenido({ m }: { m: Message }) {
  const datos = (m.payload ?? {}) as Record<string, unknown>;
  if (m.type === "LOCATION" && typeof datos.lat === "number" && typeof datos.lng === "number") {
    return (
      <a href={`https://www.google.com/maps?q=${datos.lat},${datos.lng}`} target="_blank" rel="noopener noreferrer" className="block hover:underline">
        <span className="font-medium">📍 {typeof datos.name === "string" ? datos.name : "Ubicación"}</span>
        {typeof datos.address === "string" ? <span className="block text-[13px] text-muted">{datos.address}</span> : null}
        <span className="block text-[12px] text-info">Abrir en el mapa</span>
      </a>
    );
  }
  if (m.type === "IMAGE" && datos.kind === "sticker") {
    return <p className="text-muted italic">🖼️ Sticker · todavía no se muestra aquí, se ve en WhatsApp</p>;
  }
  const archivo = ETIQUETA_DE_ARCHIVO[m.type];
  if (archivo) {
    return (
      <>
        {m.mediaUrl ? (
          <a href={m.mediaUrl} target="_blank" rel="noopener noreferrer" className="font-medium hover:underline">
            {archivo} · abrir
          </a>
        ) : (
          <p className="text-muted italic">{archivo} · todavía no se muestra aquí, se ve en WhatsApp</p>
        )}
        {m.body ? <p className="mt-1 whitespace-pre-wrap break-words">{m.body}</p> : null}
      </>
    );
  }
  if (m.type === "INTERACTIVE") return <p className="break-words">Eligió: <span className="font-medium">«{m.body ?? "una opción"}»</span></p>;
  if (m.type === "UNSUPPORTED") return <p className="text-muted italic">Mensaje que todavía no se puede mostrar aquí, se ve en WhatsApp</p>;
  return <p className="whitespace-pre-wrap break-words">{m.body}</p>;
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
  const reacciones = m.reactions ?? [];
  return (
    <div className={cn("flex animate-slide-up", inbound ? "justify-start" : "justify-end", reacciones.length > 0 && "mb-3")}>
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
        <Contenido m={m} />
        <div className="mt-0.5 flex items-center justify-end gap-1 text-[10.5px] text-muted">
          {m.aiModel ? <span className="mr-1 opacity-70">{m.aiModel}</span> : null}
          {time}
          {!inbound ? <StatusIcon status={m.status} /> : null}
        </div>
        {m.status === "FAILED" && m.error ? <p className="mt-1 text-[11px] text-danger">{m.error}</p> : null}
        {reacciones.length > 0 ? (
          <span
            role="img"
            aria-label={`Reaccionó con ${reacciones.map((r) => r.emoji).join(" ")}`}
            className={cn("absolute -bottom-3.5 rounded-full border border-border bg-surface px-1.5 py-px text-[14px] leading-5 shadow-card", inbound ? "left-2" : "right-2")}
          >
            {reacciones.map((r) => r.emoji).join("")}
          </span>
        ) : null}
      </div>
    </div>
  );
}

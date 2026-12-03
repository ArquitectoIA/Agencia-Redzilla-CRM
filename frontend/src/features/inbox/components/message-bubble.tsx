import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AlertCircle, Bot, Check, CheckCheck, ChevronDown, Clock, Download, FileText, Loader2, Play, Reply, StickyNote, X } from "lucide-react";
import { format } from "date-fns";
import { Popover } from "@/components/ui/overlays";
import { inboxService } from "../api/inbox.service";
import { useImagenDelMensaje } from "../hooks/use-inbox";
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

/** La imagen a pantalla completa; se cierra con un toque, con la X o con Escape. Va al <body> porque la burbuja anima con transform. */
function ImagenAPantallaCompleta({ src, alt, alCerrar }: { src: string; alt: string; alCerrar: () => void }) {
  useEffect(() => {
    const alTeclear = (e: KeyboardEvent) => e.key === "Escape" && alCerrar();
    window.addEventListener("keydown", alTeclear);
    return () => window.removeEventListener("keydown", alTeclear);
  }, [alCerrar]);
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="Imagen ampliada" onClick={alCerrar} className="fixed inset-0 z-[100] flex animate-fade-in items-center justify-center bg-black/85 p-4">
      <button type="button" aria-label="Cerrar la imagen" onClick={alCerrar} className="absolute top-3 right-3 inline-flex size-10 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25">
        <X className="size-6" />
      </button>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt={alt} className="max-h-[90vh] max-w-[95vw] rounded-lg object-contain" />
    </div>,
    document.body,
  );
}

/** Imagen o sticker recibido: se pide al servidor al verse y se muestra; si ya no está en WhatsApp, lo dice. */
function ImagenDelMensaje({ m, esSticker }: { m: Message; esSticker: boolean }) {
  const { data: src, isPending, error } = useImagenDelMensaje(m.conversationId, m.id, true);
  const [grande, setGrande] = useState(false);
  const etiqueta = esSticker ? "Sticker" : "Imagen";
  if (isPending) {
    return <div role="status" aria-label={`Cargando ${etiqueta.toLowerCase()}`} className={cn("animate-pulse rounded-lg bg-foreground/10", esSticker ? "size-32" : "h-44 w-56 max-w-full")} />;
  }
  if (error || !src) {
    return (
      <>
        <p className="text-muted italic">
          {esSticker ? "🖼️ Sticker" : "📷 Imagen"} · {error instanceof Error ? error.message : "no se pudo cargar"}. Se ve en WhatsApp.
        </p>
        {m.body ? <p className="mt-1 whitespace-pre-wrap break-words">{m.body}</p> : null}
      </>
    );
  }
  return (
    <>
      {/* Es una dirección de datos del propio navegador: next/image no aplica. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt={m.body ?? etiqueta}
        onClick={esSticker ? undefined : () => setGrande(true)}
        className={cn("rounded-lg", esSticker ? "size-32 object-contain" : "h-auto max-h-72 w-60 max-w-full cursor-zoom-in object-cover")}
      />
      {m.body ? <p className="mt-1 whitespace-pre-wrap break-words">{m.body}</p> : null}
      {grande ? <ImagenAPantallaCompleta src={src} alt={m.body ?? etiqueta} alCerrar={() => setGrande(false)} /> : null}
    </>
  );
}

type EstadoDelReproductor = { fase: "reposo" | "cargando" } | { fase: "listo"; url: string } | { fase: "error"; mensaje: string };

/**
 * Audio o video recibido. No se pide nada hasta que alguien toca reproducir (un video puede pesar varios MB y abrir un chat
 * no debe pedirle todos sus archivos a WhatsApp); entonces se descarga con la sesión y suena o se ve ahí mismo.
 */
function ReproductorDelMensaje({ m }: { m: Message }) {
  const esVideo = m.type === "VIDEO";
  const nombre = esVideo ? "video" : "audio";
  const [estado, setEstado] = useState<EstadoDelReproductor>({ fase: "reposo" });
  const urlActual = useRef<string | null>(null);
  useEffect(
    () => () => {
      if (urlActual.current) URL.revokeObjectURL(urlActual.current);
    },
    [],
  );

  async function cargar() {
    setEstado({ fase: "cargando" });
    try {
      const url = URL.createObjectURL(await inboxService.media(m.conversationId, m.id));
      urlActual.current = url;
      setEstado({ fase: "listo", url });
    } catch (e) {
      setEstado({ fase: "error", mensaje: e instanceof Error ? e.message : "no se pudo cargar" });
    }
  }
  // Algunos navegadores (Safari en iPhone) no reproducen el formato de las notas de voz de WhatsApp.
  const noReproduce = () => setEstado({ fase: "error", mensaje: `este navegador no puede reproducir este ${nombre}` });

  const pie = esVideo && m.body ? <p className="mt-1 whitespace-pre-wrap break-words">{m.body}</p> : null;
  if (estado.fase === "listo") {
    return (
      <>
        {esVideo ? (
          <video src={estado.url} controls autoPlay playsInline onError={noReproduce} className="max-h-72 w-60 max-w-full rounded-lg bg-black" />
        ) : (
          <audio src={estado.url} controls autoPlay onError={noReproduce} className="h-10 w-60 max-w-full" />
        )}
        {pie}
      </>
    );
  }
  if (estado.fase === "error") {
    return (
      <>
        <p className="text-muted italic">
          {esVideo ? "🎬 Video" : "🎤 Audio"} · {estado.mensaje}. Se {esVideo ? "ve" : "escucha"} en WhatsApp.{" "}
          <button type="button" onClick={cargar} className="font-medium text-brand not-italic hover:underline">
            Reintentar
          </button>
        </p>
        {pie}
      </>
    );
  }
  const cargando = estado.fase === "cargando";
  return (
    <>
      <button
        type="button"
        onClick={cargar}
        disabled={cargando}
        aria-label={cargando ? `Cargando ${nombre}` : `Reproducir ${nombre}`}
        className={cn(
          "flex items-center justify-center gap-2 rounded-lg bg-foreground/10 text-[13px] font-medium transition hover:bg-foreground/15 disabled:cursor-wait",
          esVideo ? "h-40 w-60 max-w-full flex-col" : "h-10 w-60 max-w-full",
        )}
      >
        {cargando ? <Loader2 className="size-5 animate-spin" /> : <Play className={esVideo ? "size-9" : "size-4"} />}
        {esVideo ? "Video" : "Nota de voz"}
        {cargando ? " · cargando…" : ""}
      </button>
      {pie}
    </>
  );
}

/** Descarga el archivo con el nombre que traía; nunca se abre dentro de la página. */
function DocumentoDelMensaje({ m }: { m: Message }) {
  const [estado, setEstado] = useState<"reposo" | "cargando" | { error: string }>("reposo");
  const nombre = m.attachment?.fileName || "documento";
  async function descargar() {
    setEstado("cargando");
    try {
      const url = URL.createObjectURL(await inboxService.media(m.conversationId, m.id));
      const enlace = document.createElement("a");
      enlace.href = url;
      enlace.download = nombre;
      enlace.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      setEstado("reposo");
    } catch (e) {
      setEstado({ error: e instanceof Error ? e.message : "no se pudo descargar" });
    }
  }
  return (
    <>
      <button
        type="button"
        onClick={descargar}
        disabled={estado === "cargando"}
        aria-label={`Descargar ${nombre}`}
        className="flex w-60 max-w-full items-center gap-2 rounded-lg bg-foreground/10 px-3 py-2 text-left text-[13px] font-medium transition hover:bg-foreground/15 disabled:cursor-wait"
      >
        {estado === "cargando" ? <Loader2 className="size-5 shrink-0 animate-spin" /> : <FileText className="size-5 shrink-0" />}
        <span className="min-w-0 flex-1 truncate">{nombre}</span>
        <Download className="size-4 shrink-0" />
      </button>
      {typeof estado === "object" ? (
        <p className="mt-1 text-muted italic">
          {estado.error}. Se ve en WhatsApp.{" "}
          <button type="button" onClick={descargar} className="font-medium text-brand not-italic hover:underline">
            Reintentar
          </button>
        </p>
      ) : null}
      {m.body ? <p className="mt-1 whitespace-pre-wrap break-words">{m.body}</p> : null}
    </>
  );
}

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
  // Con el archivo guardado (imagen o sticker recibidos desde que se guarda su id) se muestra de verdad.
  if (m.type === "IMAGE" && m.attachment?.kind === "IMAGE") return <ImagenDelMensaje m={m} esSticker={datos.kind === "sticker"} />;
  if ((m.type === "AUDIO" || m.type === "VIDEO") && m.attachment?.kind === m.type) return <ReproductorDelMensaje m={m} />;
  if (m.type === "DOCUMENT" && m.attachment?.kind === "DOCUMENT") return <DocumentoDelMensaje m={m} />;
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

/** Reacciones rápidas del equipo (las mismas que ofrece WhatsApp). */
const REACCIONES_RAPIDAS = ["👍", "❤️", "😂", "😮", "😢", "🙏"];

/** Qué se puede hacer con un mensaje desde la bandeja: citarlo al responder y reaccionarle. Sin esto no hay menú. */
export interface AccionesDeMensaje {
  puedeReaccionar: boolean;
  onCitar: (m: Message) => void;
  onReaccionar: (m: Message, emoji: string | null) => void;
}

/** El mensaje al que responde esta burbuja (si cita uno). */
function Cita({ payload }: { payload: Message["payload"] }) {
  const cita = (payload as { replyTo?: { preview?: string; fromContact?: boolean } } | null | undefined)?.replyTo;
  if (!cita) return null;
  return (
    <div className="mb-1 rounded-md border-l-4 border-brand/60 bg-foreground/5 px-2 py-1 text-[12.5px]" aria-label="Mensaje citado">
      <p className="text-[11px] font-semibold text-brand">{cita.fromContact ? "Cliente" : "Equipo"}</p>
      <p className="line-clamp-2 break-words text-muted">{cita.preview}</p>
    </div>
  );
}

function MenuDeMensaje({ m, acciones }: { m: Message; acciones: AccionesDeMensaje }) {
  const [abierto, setAbierto] = useState(false);
  const mia = m.reactions?.find((r) => r.actor === "USER")?.emoji;
  const puedeReaccionar = acciones.puedeReaccionar && !m.optimistic && m.status !== "FAILED" && m.status !== "PENDING";
  return (
    <Popover
      open={abierto}
      onOpenChange={setAbierto}
      align="end"
      side="bottom"
      className="w-auto p-1.5"
      trigger={
        <button
          type="button"
          aria-label="Acciones del mensaje"
          className="absolute top-1 right-1 inline-flex size-6 items-center justify-center rounded-full bg-surface/80 text-muted opacity-0 shadow-card transition group-hover/burbuja:opacity-100 hover:text-foreground focus-visible:opacity-100 data-[state=open]:opacity-100 [@media(hover:none)]:opacity-70"
        >
          <ChevronDown className="size-4" />
        </button>
      }
    >
      {puedeReaccionar ? (
        <div className="flex items-center gap-0.5">
          {REACCIONES_RAPIDAS.map((e) => (
            <button
              key={e}
              type="button"
              aria-label={mia === e ? `Quitar mi reacción ${e}` : `Reaccionar con ${e}`}
              onClick={() => {
                acciones.onReaccionar(m, mia === e ? null : e);
                setAbierto(false);
              }}
              className={cn("inline-flex size-9 items-center justify-center rounded-lg text-xl transition hover:bg-surface-2", mia === e && "bg-brand-soft")}
            >
              {e}
            </button>
          ))}
        </div>
      ) : null}
      <button
        type="button"
        onClick={() => {
          acciones.onCitar(m);
          setAbierto(false);
        }}
        className="mt-1 flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-[13px] font-medium hover:bg-surface-2"
      >
        <Reply className="size-4" /> Citar y responder
      </button>
    </Popover>
  );
}

export function MessageBubble({ m, authorName, acciones }: { m: Message; authorName?: string; acciones?: AccionesDeMensaje }) {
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
          "group/burbuja relative max-w-[78%] rounded-2xl px-3.5 py-2 text-[14px] leading-relaxed shadow-card",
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
        <Cita payload={m.payload} />
        <Contenido m={m} />
        <div className="mt-0.5 flex items-center justify-end gap-1 text-[10.5px] text-muted">
          {m.aiModel ? <span className="mr-1 opacity-70">{m.aiModel}</span> : null}
          {time}
          {!inbound ? <StatusIcon status={m.status} /> : null}
        </div>
        {m.status === "FAILED" && m.error ? <p className="mt-1 text-[11px] text-danger">{m.error}</p> : null}
        {acciones && m.type !== "TEMPLATE" ? <MenuDeMensaje m={m} acciones={acciones} /> : null}
        {reacciones.length > 0 ? (
          <span className={cn("absolute -bottom-3.5 flex gap-1", inbound ? "left-2" : "right-2")}>
            {reacciones.map((r) => (
              <span
                key={r.actor}
                role="img"
                aria-label={`${r.actor === "USER" ? "Tu equipo reaccionó con" : "Reaccionó con"} ${r.emoji}`}
                className={cn("rounded-full border bg-surface px-1.5 py-px text-[14px] leading-5 shadow-card", r.actor === "USER" ? "border-brand/40" : "border-border")}
              >
                {r.emoji}
              </span>
            ))}
          </span>
        ) : null}
      </div>
    </div>
  );
}

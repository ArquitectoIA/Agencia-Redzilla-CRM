"use client";

import { useState } from "react";
import { ChevronRight, Image as ImageIcon } from "lucide-react";
import { useImagenDelMensaje } from "../hooks/use-inbox";
import { categoriasDelChat, historialDelChat } from "../lib/medios-del-chat";
import type { Message } from "../types";
import { ImagenAPantallaCompleta } from "./message-bubble";
import { MediosDelChat, type TipoDeMedio } from "./medios-del-chat";

export function Miniatura({ m }: { m: Message }) {
  const { data: src, isPending } = useImagenDelMensaje(m.conversationId, m.id, true);
  const [grande, setGrande] = useState(false);
  if (isPending) return <div role="status" aria-label="Cargando foto" className="aspect-square animate-pulse rounded-lg bg-foreground/10" />;
  if (!src) return <div className="grid aspect-square place-items-center rounded-lg bg-surface-2 text-muted" title="No se pudo cargar esta foto"><ImageIcon className="size-4" /></div>;
  return (
    <>
      <button type="button" onClick={() => setGrande(true)} aria-label="Ver foto" className="aspect-square overflow-hidden rounded-lg bg-surface-2 focus-visible:outline-2">
        {/* Es una dirección de datos del propio navegador: next/image no aplica. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt={m.body ?? "Foto del chat"} className="size-full cursor-zoom-in object-cover transition hover:scale-105" />
      </button>
      {grande ? <ImagenAPantallaCompleta src={src} alt={m.body ?? "Foto del chat"} alCerrar={() => setGrande(false)} /> : null}
    </>
  );
}

/**
 * Lo compartido en el chat, como en WhatsApp: el botón «Archivos, enlaces y documentos» abre todo, y cada tipo (fotos,
 * videos, audios, documentos y enlaces) es un botón que abre la misma ventana ya filtrado en ese tipo. Debajo, las últimas
 * fotos en miniatura. Llamadas aún no se registran.
 */
export function FichaHistorial({ conversationId, mensajes, cargando, fallo }: { conversationId: string; mensajes: readonly Message[]; cargando: boolean; fallo: boolean }) {
  const [abierto, setAbierto] = useState<TipoDeMedio | null>(null);
  if (cargando) return <p className="text-[13px] text-muted">Cargando…</p>;
  const h = historialDelChat(mensajes);
  const enlaces = categoriasDelChat(mensajes).enlaces.length;
  if (h.total + enlaces === 0) return <p className="text-[13px] text-muted">{fallo ? "No se pudieron cargar los mensajes" : "No hay fotos, videos, audios, archivos ni enlaces en los últimos mensajes."}</p>;
  return (
    <div className="space-y-3">
      <button
        type="button"
        onClick={() => setAbierto(h.imagenes > 0 ? "imagenes" : h.videos > 0 ? "videos" : h.audios > 0 ? "audios" : h.documentos > 0 ? "documentos" : "enlaces")}
        className="flex w-full cursor-pointer items-center gap-2 rounded-lg border-2 border-border-input bg-surface px-3 py-2 text-left text-[13px] font-semibold transition hover:border-brand hover:bg-brand-soft/50"
      >
        <ImageIcon className="size-4 shrink-0 text-brand" />
        <span className="min-w-0 flex-1 truncate">Archivos, enlaces y documentos</span>
        <ChevronRight className="size-4 shrink-0 text-muted" />
      </button>
      {h.fotos.length > 0 ? (
        <div data-testid="miniaturas" className="grid grid-cols-3 gap-1.5">
          {h.fotos.map((m) => (
            <Miniatura key={m.id} m={m} />
          ))}
        </div>
      ) : null}
      {/* El chat carga por páginas: los números son de lo que ya está cargado, no de toda la conversación. */}
      <p className="text-[11px] text-muted">En los últimos mensajes del chat</p>
      <MediosDelChat conversationId={conversationId} mensajes={mensajes} tipoInicial={abierto ?? "imagenes"} open={abierto !== null} onOpenChange={(v) => !v && setAbierto(null)} />
    </div>
  );
}

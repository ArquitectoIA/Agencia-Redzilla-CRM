"use client";

import { useState } from "react";
import { FileText, Image as ImageIcon, Mic, Video } from "lucide-react";
import { useImagenDelMensaje } from "../hooks/use-inbox";
import { historialDelChat } from "../lib/medios-del-chat";
import type { Message } from "../types";
import { ImagenAPantallaCompleta } from "./message-bubble";

function Miniatura({ m }: { m: Message }) {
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

/** Lo compartido en el chat: contadores por tipo y las últimas fotos. Llamadas aún no se registran. */
export function FichaHistorial({ mensajes, cargando, fallo }: { mensajes: readonly Message[]; cargando: boolean; fallo: boolean }) {
  if (cargando) return <p className="text-[13px] text-muted">Cargando…</p>;
  const h = historialDelChat(mensajes);
  if (h.total === 0) return <p className="text-[13px] text-muted">{fallo ? "No se pudieron cargar los mensajes" : "No hay fotos, videos, audios ni archivos en los últimos mensajes."}</p>;
  const tipos = [
    { n: h.imagenes, Icono: ImageIcon, uno: "foto", varios: "fotos" },
    { n: h.videos, Icono: Video, uno: "video", varios: "videos" },
    { n: h.audios, Icono: Mic, uno: "audio", varios: "audios" },
    { n: h.documentos, Icono: FileText, uno: "documento", varios: "documentos" },
  ].filter((t) => t.n > 0);
  return (
    <div className="space-y-3">
      <ul className="flex flex-wrap gap-1.5">
        {tipos.map(({ n, Icono, uno, varios }) => (
          <li key={uno} className="inline-flex items-center gap-1.5 rounded-full bg-surface-2 px-2.5 py-1 text-[12.5px] font-medium">
            <Icono className="size-3.5 text-muted" />
            <span className="tabular">{n}</span> {n === 1 ? uno : varios}
          </li>
        ))}
      </ul>
      {h.fotos.length > 0 ? (
        <div data-testid="miniaturas" className="grid grid-cols-3 gap-1.5">
          {h.fotos.map((m) => (
            <Miniatura key={m.id} m={m} />
          ))}
        </div>
      ) : null}
      {/* El chat carga por páginas: los números son de lo que ya está cargado, no de toda la conversación. */}
      <p className="text-[11px] text-muted">En los últimos mensajes del chat</p>
    </div>
  );
}

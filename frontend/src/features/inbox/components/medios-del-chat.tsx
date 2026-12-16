"use client";

import { useState, type ReactNode } from "react";
import { ExternalLink, FileText, Image as ImageIcon, Link2, Mic, Video } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/overlays";
import { fullDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useCargarAnteriores } from "../hooks/use-inbox";
import { agruparPorMes, categoriasDelChat, sitioDelEnlace } from "../lib/medios-del-chat";
import type { Message } from "../types";
import { DocumentoDelMensaje, ReproductorDelMensaje } from "./message-bubble";
import { Miniatura } from "./ficha-historial";

export type TipoDeMedio = "imagenes" | "videos" | "audios" | "documentos" | "enlaces";

const TIPOS: { id: TipoDeMedio; nombre: string; Icono: typeof ImageIcon }[] = [
  { id: "imagenes", nombre: "Imágenes", Icono: ImageIcon },
  { id: "videos", nombre: "Videos", Icono: Video },
  { id: "audios", nombre: "Audios", Icono: Mic },
  { id: "documentos", nombre: "Documentos", Icono: FileText },
  { id: "enlaces", nombre: "Enlaces", Icono: Link2 },
];

const quien = (m: Message) => (m.direction === "INBOUND" ? "Cliente" : m.senderType === "AI" ? "Redzy" : "Equipo");

/** Una sección por mes, con su título, como en WhatsApp. */
function PorMes<T>({ items, fechaDe, children }: { items: readonly T[]; fechaDe: (i: T) => string; children: (grupo: T[]) => ReactNode }) {
  return (
    <div className="space-y-4">
      {agruparPorMes(items, fechaDe).map((g) => (
        <section key={g.titulo} aria-label={g.titulo}>
          <h4 className="mb-2 text-[11px] font-semibold tracking-wide text-muted uppercase">{g.titulo}</h4>
          {children(g.items)}
        </section>
      ))}
    </div>
  );
}

/** Una fila de la lista de videos, audios o documentos: quién y cuándo, y debajo el archivo. */
function Fila({ m, children }: { m: Message; children: ReactNode }) {
  return (
    <li className="space-y-1.5 rounded-xl border border-border bg-surface-2/50 px-3 py-2.5">
      <p className="text-[11.5px] text-muted">
        {quien(m)} · {fullDate(m.createdAt)}
      </p>
      {children}
    </li>
  );
}

/**
 * Todo lo compartido en el chat, como «Archivos, enlaces y documentos» de WhatsApp: una ventana con un filtro por tipo
 * (imágenes, videos, audios, documentos y enlaces), cada uno con su cuenta, y lo más nuevo primero, agrupado por mes. El chat
 * carga por páginas: «Cargar mensajes anteriores» trae más historia y suma lo que haya ahí.
 */
export function MediosDelChat({ conversationId, mensajes, tipoInicial, open, onOpenChange }: { conversationId: string; mensajes: readonly Message[]; tipoInicial: TipoDeMedio; open: boolean; onOpenChange: (v: boolean) => void }) {
  const [elegido, setElegido] = useState<TipoDeMedio | null>(null);
  const tipo = elegido ?? tipoInicial;
  const c = categoriasDelChat(mensajes);
  const anteriores = useCargarAnteriores(conversationId);
  const cuentas: Record<TipoDeMedio, number> = { imagenes: c.imagenes.length, videos: c.videos.length, audios: c.audios.length, documentos: c.documentos.length, enlaces: c.enlaces.length };

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (!v) setElegido(null);
        onOpenChange(v);
      }}
      title="Archivos, enlaces y documentos"
      description="Lo que se ha compartido en este chat, separado por tipo."
      className="max-w-2xl"
    >
      <div role="tablist" aria-label="Tipo de archivo" className="-mx-1 mb-3 flex gap-1 overflow-x-auto px-1 pb-1">
        {TIPOS.map(({ id, nombre, Icono }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tipo === id}
            onClick={() => setElegido(id)}
            className={cn(
              "inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full border-2 px-3 py-1.5 text-[13px] font-semibold transition",
              tipo === id ? "border-brand bg-brand-soft text-brand" : "border-border-input bg-surface text-foreground hover:border-foreground/40",
            )}
          >
            <Icono className="size-4" /> {nombre}
            <span className="tabular rounded-full bg-foreground/10 px-1.5 text-[11px]">{cuentas[id]}</span>
          </button>
        ))}
      </div>

      <div role="tabpanel" aria-label={TIPOS.find((t) => t.id === tipo)!.nombre} className="max-h-[55vh] min-h-40 overflow-y-auto pr-1">
        {cuentas[tipo] === 0 ? (
          <p className="py-10 text-center text-sm text-muted">No hay {TIPOS.find((t) => t.id === tipo)!.nombre.toLowerCase()} en los mensajes cargados.</p>
        ) : tipo === "imagenes" ? (
          <PorMes items={c.imagenes} fechaDe={(m) => m.createdAt}>
            {(grupo) => (
              <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-4">
                {grupo.map((m) => (
                  <Miniatura key={m.id} m={m} />
                ))}
              </div>
            )}
          </PorMes>
        ) : tipo === "enlaces" ? (
          <PorMes items={c.enlaces} fechaDe={(e) => e.mensaje.createdAt}>
            {(grupo) => (
              <ul className="space-y-1.5">
                {grupo.map((e, i) => (
                  <li key={`${e.mensaje.id}-${i}`}>
                    <a href={e.url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-3 rounded-xl border border-border bg-surface-2/50 px-3 py-2.5 transition hover:border-brand/50 hover:bg-brand-soft/40">
                      <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-lg bg-sky-500/15 text-sky-600 dark:text-sky-400">
                        <Link2 className="size-4" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13.5px] font-semibold">{sitioDelEnlace(e.url)}</span>
                        <span className="block truncate text-[12px] text-info">{e.url}</span>
                        <span className="block text-[11.5px] text-muted">
                          {quien(e.mensaje)} · {fullDate(e.mensaje.createdAt)}
                        </span>
                      </span>
                      <ExternalLink className="size-4 shrink-0 text-muted" />
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </PorMes>
        ) : (
          <PorMes items={c[tipo]} fechaDe={(m) => m.createdAt}>
            {(grupo) => (
              <ul className="space-y-2">
                {grupo.map((m) => (
                  <Fila key={m.id} m={m}>
                    {tipo === "documentos" ? <DocumentoDelMensaje m={m} /> : <ReproductorDelMensaje m={{ ...m, type: m.attachment!.kind }} />}
                  </Fila>
                ))}
              </ul>
            )}
          </PorMes>
        )}
      </div>

      <div className="mt-3 flex items-center justify-between gap-3 border-t border-border pt-3">
        <p className="text-[11.5px] text-muted">Se muestra lo de los mensajes cargados del chat.</p>
        <Button variant="secondary" size="sm" onClick={() => anteriores.mutate()} loading={anteriores.isPending} disabled={anteriores.isPending}>
          Cargar mensajes anteriores
        </Button>
      </div>
    </Dialog>
  );
}

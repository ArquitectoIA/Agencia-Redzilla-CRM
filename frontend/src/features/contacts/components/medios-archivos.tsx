"use client";

import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowDownLeft, ArrowUpRight, ExternalLink, File, FileAudio, FileText, FileVideo, Image as ImageIcon, Link2 } from "lucide-react";
import { Card, CardHeader, Skeleton } from "@/components/ui/primitives";
import { inboxService } from "@/features/inbox/api/inbox.service";
import { fullDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useContactMedia } from "../hooks/use-contacts";
import type { MediaKind, PersonMediaItem } from "../types";

const FILTROS: { value: "all" | MediaKind; label: string }[] = [
  { value: "all", label: "Todo" },
  { value: "image", label: "Imágenes" },
  { value: "audio", label: "Audios" },
  { value: "document", label: "Documentos" },
  { value: "video", label: "Videos" },
  { value: "link", label: "Enlaces" },
];
const ICONO: Record<MediaKind, typeof File> = { image: ImageIcon, audio: FileAudio, document: FileText, video: FileVideo, link: Link2 };
const NOMBRE: Record<MediaKind, string> = { image: "Imagen", audio: "Audio", document: "Documento", video: "Video", link: "Enlace" };
const PAGINA = 8;

const peso = (b: number | null) => (b == null ? "" : b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1024 / 1024).toFixed(1).replace(".", ",")} MB`);
const dominio = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
};

/** El archivo del mensaje, pedido con la sesión de quien mira. `null` mientras llega o si ya no está disponible. */
function useArchivo(item: PersonMediaItem, activo: boolean) {
  const q = useQuery({ queryKey: ["contact-media-file", item.conversationId, item.messageId], queryFn: () => inboxService.media(item.conversationId, item.messageId), enabled: activo, staleTime: Infinity, retry: false });
  const url = useMemo(() => (q.data ? URL.createObjectURL(q.data) : null), [q.data]);
  useEffect(() => () => (url ? URL.revokeObjectURL(url) : undefined), [url]);
  return { url, cargando: q.isFetching, fallo: q.isError, datos: q.data };
}

/**
 * «Medios y archivos»: todo lo que se ha compartido en las conversaciones con este cliente (imágenes, audios, documentos, videos
 * y enlaces), con filtros por tipo, para ver el detalle de lo hablado sin abrir cada chat.
 */
export function MediosArchivos({ personId }: { personId: string }) {
  const { data, isPending, isError } = useContactMedia(personId);
  const [filtro, setFiltro] = useState<"all" | MediaKind>("all");
  const [visibles, setVisibles] = useState(PAGINA);

  const total = data ? Object.values(data.counts).reduce((a, b) => a + b, 0) : 0;
  const items = (data?.items ?? []).filter((i) => filtro === "all" || i.kind === filtro);

  return (
    <Card>
      <CardHeader title="Medios y archivos" description="Lo que se ha compartido en sus conversaciones" />
      <div className="space-y-3 px-5 pt-3 pb-5">
        {/* Sin nada compartido no hay qué filtrar; con algo, solo se ofrecen los tipos que existen. */}
        {total > 0 ? (
        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Tipo de archivo">
          {FILTROS.map((f) => {
            const n = f.value === "all" ? total : (data?.counts[f.value] ?? 0);
            if (f.value !== "all" && n === 0) return null;
            const on = filtro === f.value;
            return (
              <button
                key={f.value}
                type="button"
                role="tab"
                aria-selected={on}
                onClick={() => {
                  setFiltro(f.value);
                  setVisibles(PAGINA);
                }}
                className={cn("inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[12.5px] font-medium transition", on ? "border-brand/40 bg-brand/5 text-brand" : "border-border bg-surface text-muted hover:bg-surface-2")}
              >
                {f.label}
                <span className={cn("tabular rounded-md px-1.5 text-[11px]", on ? "bg-brand text-brand-foreground" : "bg-surface-2")}>{n}</span>
              </button>
            );
          })}
        </div>
        ) : null}

        {isPending ? <Skeleton className="h-24 rounded-xl" /> : null}
        {isError ? <p className="text-sm text-danger">No se pudieron cargar los archivos.</p> : null}
        {data && items.length === 0 ? <p className="py-3 text-sm text-muted">{total === 0 ? "Todavía no se han compartido archivos ni enlaces." : "No hay nada de este tipo."}</p> : null}

        <ul className="space-y-2">
          {items.slice(0, visibles).map((i) => (
            <Fila key={i.id} item={i} />
          ))}
        </ul>
        {items.length > visibles ? (
          <button type="button" onClick={() => setVisibles((v) => v + PAGINA)} className="text-[13px] text-brand hover:underline">
            Ver más ({items.length - visibles})
          </button>
        ) : null}
        {data?.truncated ? <p className="text-[12px] text-muted">Se muestran los más recientes.</p> : null}
      </div>
    </Card>
  );
}

export function Fila({ item }: { item: PersonMediaItem }) {
  const Icono = ICONO[item.kind];
  const [abierto, setAbierto] = useState(false);
  const esArchivo = item.kind !== "link";
  // Imágenes y audios se piden al verlas; documentos y videos, solo al abrirlos o descargarlos.
  const { url, cargando, fallo, datos } = useArchivo(item, esArchivo && (item.kind === "image" || abierto));
  const nombre = item.kind === "link" ? dominio(item.url ?? "") : (item.fileName ?? NOMBRE[item.kind]);

  function descargar() {
    setAbierto(true);
  }

  return (
    <li className="rounded-xl border border-border px-3 py-2.5">
      <div className="flex items-center gap-3">
        {item.kind === "image" && url ? (
          <a href={url} target="_blank" rel="noopener noreferrer" className="shrink-0">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={url} alt={nombre} className="size-12 rounded-lg object-cover" />
          </a>
        ) : (
          <span className="grid size-12 shrink-0 place-items-center rounded-lg bg-surface-2 text-muted">
            <Icono className="size-5" />
          </span>
        )}
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13.5px] font-medium">{nombre}</p>
          <p className="flex flex-wrap items-center gap-x-1.5 text-[12px] text-muted">
            {item.direction === "IN" ? <ArrowDownLeft className="size-3 text-emerald-600" aria-label="Lo envió el cliente" /> : <ArrowUpRight className="size-3 text-sky-600" aria-label="Lo enviaron ustedes" />}
            <span>{item.direction === "IN" ? "Del cliente" : "Enviado"}</span>·<span>{fullDate(item.at)}</span>
            {item.sizeBytes ? (
              <>
                ·<span>{peso(item.sizeBytes)}</span>
              </>
            ) : null}
          </p>
        </div>
        {item.kind === "link" ? (
          <a href={item.url ?? "#"} target="_blank" rel="noopener noreferrer" className="rounded-md p-1.5 text-muted hover:bg-surface-2 hover:text-foreground" aria-label="Abrir enlace">
            <ExternalLink className="size-4" />
          </a>
        ) : item.kind !== "image" && item.kind !== "audio" ? (
          <button type="button" onClick={descargar} className="rounded-md px-2 py-1 text-[12.5px] font-medium text-brand hover:bg-brand/5">
            {cargando ? "Abriendo…" : "Abrir"}
          </button>
        ) : null}
      </div>
      {item.kind === "audio" ? (
        <div className="mt-2">
          {url ? (
            <audio controls src={url} className="h-9 w-full" />
          ) : fallo ? (
            <p className="text-[12px] text-muted">El audio ya no está disponible.</p>
          ) : (
            <button type="button" onClick={() => setAbierto(true)} className="text-[12.5px] font-medium text-brand hover:underline">
              {cargando ? "Cargando…" : "Reproducir"}
            </button>
          )}
        </div>
      ) : null}
      {item.kind === "video" && url ? <video controls src={url} className="mt-2 max-h-64 w-full rounded-lg" /> : null}
      {item.kind === "document" && datos ? <DocumentoListo nombre={item.fileName} blob={datos} /> : null}
      {esArchivo && fallo ? <p className="mt-1 text-[12px] text-muted">Este archivo ya no está disponible.</p> : null}
    </li>
  );
}

/** Abre el documento ya descargado en otra pestaña (una sola vez). */
function DocumentoListo({ nombre, blob }: { nombre: string | null; blob: Blob }) {
  const [u] = useState(() => URL.createObjectURL(blob));
  return (
    <a href={u} target="_blank" rel="noopener noreferrer" download={nombre ?? undefined} className="mt-1 inline-block text-[12.5px] font-medium text-brand hover:underline">
      Ver / descargar {nombre ?? "documento"}
    </a>
  );
}

const SECCIONES: { kind: MediaKind; titulo: string; vacio: string }[] = [
  { kind: "image", titulo: "Fotos", vacio: "Sin fotos" },
  { kind: "video", titulo: "Videos", vacio: "Sin videos" },
  { kind: "audio", titulo: "Audios", vacio: "Sin audios" },
  { kind: "document", titulo: "Documentos y archivos", vacio: "Sin documentos" },
  { kind: "link", titulo: "Enlaces", vacio: "Sin enlaces" },
];

/**
 * Pestaña «Archivos»: todo lo que se compartió en los chats con este cliente, separado por tipo (fotos, videos, audios, documentos
 * y enlaces), cada tipo en su propio bloque con su cantidad. Solo se muestran los tipos que existen.
 */
export function ArchivosPorTipo({ personId }: { personId: string }) {
  const { data, isPending, isError } = useContactMedia(personId);
  if (isPending) return <Skeleton className="h-40 rounded-2xl" />;
  if (isError) return <p className="text-sm text-danger">No se pudieron cargar los archivos.</p>;
  const total = data ? Object.values(data.counts).reduce((a, b) => a + b, 0) : 0;
  if (!data || total === 0) {
    return (
      <Card className="px-5 py-10 text-center">
        <span className="mx-auto grid size-12 place-items-center rounded-full bg-brand/10 text-brand">
          <File className="size-5" aria-hidden />
        </span>
        <p className="mt-3 text-[14px] font-semibold">Todavía no se han compartido archivos ni enlaces</p>
        <p className="mt-0.5 text-[12.5px] text-muted">Las fotos, videos, audios, documentos y enlaces de los chats aparecerán aquí, separados por tipo.</p>
      </Card>
    );
  }
  const bloques = SECCIONES.map((sec) => ({ ...sec, items: data.items.filter((i) => i.kind === sec.kind), n: data.counts[sec.kind] ?? 0 })).filter((b) => b.n > 0);
  const fotos = bloques.find((b) => b.kind === "image");
  const otros = bloques.filter((b) => b.kind !== "image");
  return (
    <div className="space-y-5">
      {fotos ? <Seccion bloque={fotos} /> : null}
      {otros.length ? (
        <div className="grid items-start gap-5 @3xl:grid-cols-2">
          {otros.map((b) => (
            <Seccion key={b.kind} bloque={b} />
          ))}
        </div>
      ) : null}
      {data.truncated ? <p className="text-[12px] text-muted">Se muestran los más recientes.</p> : null}
    </div>
  );
}

function Seccion({ bloque }: { bloque: { kind: MediaKind; titulo: string; items: PersonMediaItem[]; n: number } }) {
  const Icono = ICONO[bloque.kind];
  const paso = bloque.kind === "image" ? 12 : 5;
  const [visibles, setVisibles] = useState(paso);
  return (
    <Card aria-label={bloque.titulo}>
      <div className="flex items-center gap-2.5 px-5 pt-4">
        <span className="grid size-8 place-items-center rounded-lg bg-brand/10 text-brand">
          <Icono className="size-4" aria-hidden />
        </span>
        <h3 className="text-[15px] font-semibold">{bloque.titulo}</h3>
        <span className="tabular rounded-full border border-border bg-white px-2 py-0.5 text-[11.5px] font-semibold text-zinc-700">{bloque.n}</span>
      </div>
      <div className="space-y-2 px-5 pt-3 pb-5">
        {bloque.kind === "image" ? (
          <ul className="grid grid-cols-3 gap-2 @xl:grid-cols-4 @3xl:grid-cols-6">
            {bloque.items.slice(0, visibles).map((i) => (
              <Miniatura key={i.id} item={i} />
            ))}
          </ul>
        ) : (
          <ul className="space-y-2">
            {bloque.items.slice(0, visibles).map((i) => (
              <Fila key={i.id} item={i} />
            ))}
          </ul>
        )}
        {bloque.items.length > visibles ? (
          <button type="button" onClick={() => setVisibles((v) => v + paso)} className="cursor-pointer text-[13px] font-medium text-brand hover:underline">
            Ver más ({bloque.items.length - visibles})
          </button>
        ) : null}
      </div>
    </Card>
  );
}

function Miniatura({ item }: { item: PersonMediaItem }) {
  const { url, cargando, fallo } = useArchivo(item, true);
  return (
    <li className="aspect-square overflow-hidden rounded-xl border border-border bg-surface-2">
      {url ? (
        <a href={url} target="_blank" rel="noopener noreferrer" title={fullDate(item.at)} className="block size-full">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={url} alt={item.fileName ?? "Foto del chat"} className="size-full object-cover transition hover:scale-105" />
        </a>
      ) : (
        <span className="grid size-full place-items-center text-[11px] text-muted">{cargando ? "…" : fallo ? "No disponible" : ""}</span>
      )}
    </li>
  );
}

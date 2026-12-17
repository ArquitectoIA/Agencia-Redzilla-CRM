"use client";

import { useId, useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, ExternalLink, Pencil, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { HojaInferior } from "@/components/ui/hoja-inferior";
import { Dialog } from "@/components/ui/overlays";
import { Card, CardHeader, Input, Skeleton } from "@/components/ui/primitives";
import { aIncrustable } from "@/features/ayuda/lib/video";
import type { VideoBorrador, VideoDeCapacitacion } from "../api/soporte.service";
import { useSoporteMutations, useVideosDeAdmin } from "../hooks/use-soporte-admin";

const VACIO: VideoBorrador = { titulo: "", tema: "", url: "" };
const esHttps = (v: string) => {
  try {
    return new URL(v.trim()).protocol === "https:";
  } catch {
    return false;
  }
};
/** Campo con su etiqueta unida (lector de pantalla y toque en la etiqueta) y su ayuda debajo. */
function Campo({ etiqueta, ayuda, children }: { etiqueta: string; ayuda?: ReactNode; children: (id: string) => ReactNode }) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-[13px] font-medium">
        {etiqueta}
      </label>
      {children(id)}
      {ayuda ? <p className="mt-1 text-xs text-muted">{ayuda}</p> : null}
    </div>
  );
}

const HOJA_ABAJO = "max-sm:top-auto max-sm:bottom-0 max-sm:left-0 max-sm:w-full max-sm:max-w-none max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-b-none max-sm:pb-[env(safe-area-inset-bottom)]";

/** Hoja para agregar o editar un video: tres campos en una columna y el botón principal fijo abajo (el teclado no lo tapa). */
function FormularioDeVideo({ video, onCerrar }: { video: VideoDeCapacitacion | "nuevo" | null; onCerrar: () => void }) {
  const { crearVideo, editarVideo } = useSoporteMutations();
  const [datos, setDatos] = useState<VideoBorrador>(VACIO);
  // Al abrir la hoja con otro video, los campos parten de ese video (se ajusta al dibujar, sin un efecto aparte).
  const [abiertoCon, setAbiertoCon] = useState<typeof video>(null);
  if (video !== abiertoCon) {
    setAbiertoCon(video);
    if (video === "nuevo") setDatos(VACIO);
    else if (video) setDatos({ titulo: video.titulo, tema: video.tema, url: video.url });
  }
  const completo = datos.titulo.trim() !== "" && datos.tema.trim() !== "" && esHttps(datos.url);
  const guardando = crearVideo.isPending || editarVideo.isPending;
  const incrustable = datos.url !== "" && esHttps(datos.url) ? aIncrustable(datos.url) : null;

  function guardar() {
    if (!completo || !video) return;
    const limpio = { titulo: datos.titulo.trim(), tema: datos.tema.trim(), url: datos.url.trim() };
    if (video === "nuevo") crearVideo.mutate(limpio, { onSuccess: onCerrar });
    else editarVideo.mutate({ id: video.id, datos: limpio }, { onSuccess: onCerrar });
  }

  return (
    <HojaInferior
      open={video !== null}
      onOpenChange={(v) => !v && onCerrar()}
      title={video === "nuevo" ? "Agregar video" : "Editar video"}
      footer={
        <Button type="submit" form="form-video" variant="primary" className="min-h-11 w-full" disabled={!completo} loading={guardando}>
          Guardar video
        </Button>
      }
    >
      <form
        id="form-video"
        className="grid gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          guardar();
        }}
      >
        <Campo etiqueta="Título">
          {(id) => <Input id={id} className="h-11 text-base" type="text" inputMode="text" maxLength={120} value={datos.titulo} onChange={(e) => setDatos({ ...datos, titulo: e.currentTarget.value })} />}
        </Campo>
        <Campo etiqueta="Tema" ayuda="Los videos del mismo tema salen juntos en «Aprende».">
          {(id) => <Input id={id} className="h-11 text-base" type="text" inputMode="text" maxLength={60} value={datos.tema} onChange={(e) => setDatos({ ...datos, tema: e.currentTarget.value })} />}
        </Campo>
        <Campo
          etiqueta="Enlace del video"
          ayuda={datos.url === "" ? "Pega el enlace de YouTube o Vimeo." : !esHttps(datos.url) ? <span className="text-danger">Debe empezar por https://</span> : incrustable ? "Se verá dentro de la app." : "No es de YouTube ni Vimeo: se abrirá como enlace."}
        >
          {(id) => <Input id={id} className="h-11 text-base" type="url" inputMode="url" autoComplete="off" autoCapitalize="off" spellCheck={false} placeholder="https://" value={datos.url} onChange={(e) => setDatos({ ...datos, url: e.currentTarget.value })} />}
        </Campo>
      </form>
    </HojaInferior>
  );
}

/** «Soporte» → videos de «Aprende»: título, tema y enlace. Cada video es una tarjeta con sus botones del tamaño del dedo. */
export function VideosDeCapacitacion() {
  const { data, isLoading, isError } = useVideosDeAdmin();
  const { borrarVideo, ordenarVideos } = useSoporteMutations();
  const [formulario, setFormulario] = useState<VideoDeCapacitacion | "nuevo" | null>(null);
  const [porBorrar, setPorBorrar] = useState<VideoDeCapacitacion | null>(null);
  const lista = data ?? [];

  function mover(i: number, delta: -1 | 1) {
    const ids = lista.map((v) => v.id);
    const j = i + delta;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j]!, ids[i]!];
    ordenarVideos.mutate(ids);
  }

  return (
    <Card>
      <CardHeader
        className="max-sm:flex-col"
        title="Videos de capacitación"
        description="Los ven todas las cuentas en «Aprende», dentro de Ayuda. Se muestran agrupados por tema, en este orden."
        action={
          <Button variant="primary" className="min-h-11 max-sm:w-full" onClick={() => setFormulario("nuevo")}>
            <Plus /> Agregar video
          </Button>
        }
      />
      <div className="px-5 pt-4 pb-5">
        {isLoading ? (
          <Skeleton className="h-24 w-full" />
        ) : isError ? (
          <p role="alert" className="text-sm text-danger">
            No se pudieron cargar los videos. Recarga la página.
          </p>
        ) : lista.length === 0 ? (
          <p className="text-[13px] text-muted">Todavía no hay videos. Mientras tanto, las cuentas ven el tutorial para conectar su número.</p>
        ) : (
          <ul className="grid gap-3 lg:grid-cols-2">
            {lista.map((v, i) => (
              <li key={v.id} data-testid="video-de-capacitacion" className="min-w-0 space-y-3 rounded-xl border border-border bg-surface p-4">
                <div className="min-w-0">
                  <p className="text-[12px] font-semibold tracking-wide text-muted uppercase break-words">{v.tema}</p>
                  <p className="font-display text-base font-bold break-words">{v.titulo}</p>
                  <a href={v.url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-1 text-[13px] break-all text-brand underline-offset-4 hover:underline">
                    <ExternalLink className="size-3.5 shrink-0" aria-hidden /> {v.url}
                  </a>
                </div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <Button className="min-h-11" aria-label={`Subir ${v.titulo}`} disabled={i === 0 || ordenarVideos.isPending} onClick={() => mover(i, -1)}>
                    <ArrowUp /> Subir
                  </Button>
                  <Button className="min-h-11" aria-label={`Bajar ${v.titulo}`} disabled={i === lista.length - 1 || ordenarVideos.isPending} onClick={() => mover(i, 1)}>
                    <ArrowDown /> Bajar
                  </Button>
                  <Button className="min-h-11" aria-label={`Editar ${v.titulo}`} onClick={() => setFormulario(v)}>
                    <Pencil /> Editar
                  </Button>
                  <Button variant="danger" className="min-h-11" aria-label={`Borrar ${v.titulo}`} onClick={() => setPorBorrar(v)}>
                    <Trash2 /> Borrar
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <FormularioDeVideo video={formulario} onCerrar={() => setFormulario(null)} />

      <Dialog
        open={!!porBorrar}
        onOpenChange={(v) => !v && setPorBorrar(null)}
        title="Borrar video"
        description={porBorrar ? `«${porBorrar.titulo}» dejará de verse en «Aprende» de todas las cuentas.` : undefined}
        className={HOJA_ABAJO}
        footer={
          <div className="flex w-full flex-col gap-2 sm:flex-row sm:justify-end">
            <Button className="min-h-11" onClick={() => setPorBorrar(null)}>
              Cancelar
            </Button>
            <Button variant="danger" className="min-h-11" loading={borrarVideo.isPending} onClick={() => porBorrar && borrarVideo.mutate(porBorrar.id, { onSuccess: () => setPorBorrar(null) })}>
              Borrar
            </Button>
          </div>
        }
      />
    </Card>
  );
}

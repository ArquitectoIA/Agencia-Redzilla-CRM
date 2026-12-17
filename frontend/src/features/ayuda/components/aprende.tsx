"use client";

import { useState } from "react";
import { Check, ChevronDown, PlayCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useMarcarVisto, useVideosDeCapacitacion, useVideosVistos } from "../hooks/use-ayuda";
import type { VideoCapacitacion } from "../api/ayuda.service";
import { Reproductor } from "./reproductor";
import { TutorialConexion } from "./tutorial-conexion";

/** Los videos agrupados por tema, en el orden en que llegaron. */
function porTema(videos: VideoCapacitacion[]) {
  const temas = new Map<string, VideoCapacitacion[]>();
  for (const v of videos) temas.set(v.tema, [...(temas.get(v.tema) ?? []), v]);
  return [...temas.entries()];
}

/** «Aprende»: videos cortos por tema que se ven sin salir de la app y se pueden marcar como vistos. Sin videos, muestra el tutorial de conexión. */
export function Aprende() {
  const videos = useVideosDeCapacitacion();
  const vistos = useVideosVistos();
  const marcar = useMarcarVisto();
  const [abierto, setAbierto] = useState<string | null>(null);

  const lista = videos.data ?? [];
  const yaVistos = vistos.data ?? new Set<string>();
  const totalVistos = lista.filter((v) => yaVistos.has(v.id)).length;

  return (
    <section aria-labelledby="aprende-titulo" className="min-w-0 space-y-3 border-t border-border pt-4">
      <div className="flex items-baseline justify-between gap-3">
        <h3 id="aprende-titulo" className="text-sm font-semibold">
          Aprende
        </h3>
        {lista.length > 0 ? (
          <p className="text-[12px] text-muted" aria-live="polite">
            {totalVistos} de {lista.length} vistos
          </p>
        ) : null}
      </div>

      {videos.isLoading ? (
        <p className="text-[13px] text-muted">Cargando videos…</p>
      ) : videos.isError ? (
        <p role="alert" className="text-[13px] text-danger">
          No se pudieron cargar los videos. Cierra esta ventana y vuelve a abrirla.
        </p>
      ) : lista.length === 0 ? (
        <>
          <p className="text-[13px] text-muted">Aún no hay videos. Mientras tanto, esto te ayuda a conectar tu número:</p>
          <TutorialConexion />
        </>
      ) : (
        porTema(lista).map(([tema, items]) => (
          <div key={tema} role="group" aria-label={tema} className="space-y-1.5">
            <h4 className="text-[12px] font-semibold tracking-wide text-muted uppercase">{tema}</h4>
            <ul className="space-y-1.5">
              {items.map((v) => {
                const visto = yaVistos.has(v.id);
                const abierta = abierto === v.id;
                return (
                  <li key={v.id} className="min-w-0 rounded-xl border border-border bg-surface">
                    <button
                      type="button"
                      aria-expanded={abierta}
                      onClick={() => setAbierto(abierta ? null : v.id)}
                      className="flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-xl px-3 py-2 text-left text-[14px]"
                    >
                      {visto ? <Check className="size-5 shrink-0 text-success" aria-hidden /> : <PlayCircle className="size-5 shrink-0 text-brand" aria-hidden />}
                      <span className="min-w-0 flex-1 break-words">{v.titulo}</span>
                      {visto ? <span className="shrink-0 text-[12px] text-muted">Visto</span> : null}
                      <ChevronDown className={cn("size-4 shrink-0 text-muted transition-transform", abierta && "rotate-180")} aria-hidden />
                    </button>
                    {abierta ? (
                      <div className="space-y-2 pb-3">
                        {/* El video ocupa todo el ancho de la tarjeta; solo el botón y el enlace llevan margen. */}
                        <Reproductor titulo={v.titulo} url={v.url} />
                        <Button
                          type="button"
                          size="lg"
                          variant={visto ? "secondary" : "primary"}
                          aria-pressed={visto}
                          className="mx-3 w-[calc(100%-1.5rem)]"
                          onClick={() => marcar.mutate({ id: v.id, visto: !visto })}
                        >
                          {visto ? "Visto ✓ (quitar la marca)" : "Marcar como visto"}
                        </Button>
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </div>
        ))
      )}
    </section>
  );
}

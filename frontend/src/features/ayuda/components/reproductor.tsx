import { ExternalLink } from "lucide-react";
import { aIncrustable } from "../lib/video";

/** Reproduce el video dentro de la app, a todo el ancho. Un enlace que no es de YouTube o Vimeo no se incrusta: se ofrece abrirlo. */
export function Reproductor({ titulo, url }: { titulo: string; url: string }) {
  const video = aIncrustable(url);
  if (!video) {
    const seguro = /^https:\/\//i.test(url) ? url : null;
    return seguro ? (
      <a href={seguro} target="_blank" rel="noopener noreferrer" className="mx-3 flex min-h-11 items-center gap-2 text-[13px] font-medium text-brand underline-offset-4 hover:underline">
        <ExternalLink className="size-4" aria-hidden /> Abrir el video en otra pestaña
      </a>
    ) : (
      <p className="mx-3 text-[13px] text-muted">Este video no se puede reproducir ahora.</p>
    );
  }
  return (
    <div className="aspect-video w-full overflow-hidden bg-black">
      <iframe
        src={video.embedUrl}
        title={`Video: ${titulo}`}
        loading="lazy"
        className="size-full border-0"
        allow="encrypted-media; picture-in-picture; fullscreen"
        allowFullScreen
        referrerPolicy="strict-origin-when-cross-origin"
      />
    </div>
  );
}

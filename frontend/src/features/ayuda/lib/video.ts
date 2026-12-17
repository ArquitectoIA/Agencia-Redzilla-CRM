/** De un enlace de YouTube o Vimeo saca la dirección para incrustarlo. Cualquier otro enlace se rechaza (lista cerrada). */
export type VideoIncrustable = { proveedor: "youtube" | "vimeo"; embedUrl: string };

const ID_YOUTUBE = /^[A-Za-z0-9_-]{11}$/;
/** Con 11 letras también pasarían como «id», pero son listas y transmisiones en vivo, no un video. */
const NO_ES_VIDEO = new Set(["videoseries", "live_stream"]);
const ID_VIMEO = /^\d{6,12}$/;

export function aIncrustable(enlace: string): VideoIncrustable | null {
  let url: URL;
  try {
    url = new URL(enlace.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:") return null;
  const host = url.hostname.replace(/^(www|m)\./, "");
  const partes = url.pathname.split("/").filter(Boolean);

  let youtube: string | undefined;
  if (host === "youtu.be") youtube = partes[0];
  else if (host === "youtube.com" || host === "youtube-nocookie.com") {
    if (partes[0] === "watch") youtube = url.searchParams.get("v") ?? undefined;
    else if (partes[0] === "embed" || partes[0] === "shorts" || partes[0] === "live") youtube = partes[1];
  }
  if (youtube && ID_YOUTUBE.test(youtube) && !NO_ES_VIDEO.has(youtube)) return { proveedor: "youtube", embedUrl: `https://www.youtube-nocookie.com/embed/${youtube}?rel=0&playsinline=1` };

  let vimeo: string | undefined;
  if (host === "vimeo.com") {
    // Un showcase o álbum trae su propio número antes del video: se toma el que sigue a «video(s)». Un enlace privado (id/hash) no se incrusta.
    const marca = partes.findIndex((p) => p === "video" || p === "videos");
    if (marca >= 0) vimeo = partes[marca + 1];
    else if (partes.length === 1 || (partes[0] === "channels" && partes.length === 3)) vimeo = partes[partes.length - 1];
  }
  else if (host === "player.vimeo.com" && partes[0] === "video") vimeo = partes[1];
  if (vimeo && ID_VIMEO.test(vimeo)) return { proveedor: "vimeo", embedUrl: `https://player.vimeo.com/video/${vimeo}?playsinline=1` };

  return null;
}

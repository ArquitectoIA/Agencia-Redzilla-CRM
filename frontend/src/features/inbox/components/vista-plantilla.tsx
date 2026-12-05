"use client";

import { FileText, Video } from "lucide-react";
import { useImagenLocal, useTemplateMedia } from "../hooks/use-inbox";
import { ARCHIVOS } from "../lib/plantilla-borrador";
import { partes, type TemplateValues } from "../lib/plantillas";
import type { MessageTemplate } from "../types";

/** El archivo del encabezado: el elegido ahora, el fijo de la plantilla o el aviso de que se elige al enviar. */
function Archivo({ template, archivo, borrador }: { template: MessageTemplate; archivo?: File | null; borrador?: boolean }) {
  const tipo = template.structure.headerMedia!;
  const fijo = template.structure.needsMedia ? null : (template.media ?? null);
  const local = useImagenLocal(tipo === "IMAGE" ? archivo : null);
  const guardada = useTemplateMedia(template.id, fijo?.sizeBytes, tipo === "IMAGE" && Boolean(fijo) && !archivo);

  if (!archivo && !fijo) {
    const que = `${tipo === "IMAGE" ? "la" : "el"} ${ARCHIVOS[tipo].nombre.toLowerCase()}`;
    if (borrador) return <p className="rounded-lg bg-foreground/10 px-3 py-6 text-center text-[12px] text-muted">Aquí va {que}</p>;
    return <p className="rounded-lg border border-dashed border-border px-3 py-4 text-center text-[12px] text-muted">Aquí va {tipo === "IMAGE" ? "la" : "el"} {ARCHIVOS[tipo].nombre.toLowerCase()}: se elige al enviar.</p>;
  }
  if (tipo === "IMAGE") {
    const src = local || guardada.data;
    if (!src && (archivo ? local === null : guardada.isPending)) return <div role="status" aria-label="Cargando imagen" className="h-40 w-full animate-pulse rounded-lg bg-foreground/10" />;
    if (!src) return <p className="text-[12px] text-muted italic">📷 Imagen · no se pudo mostrar aquí, pero se envía con la plantilla.</p>;
    // Es una dirección del propio navegador: next/image no aplica.
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={src} alt={borrador ? "Imagen del encabezado" : "Imagen de la plantilla"} className="max-h-48 w-full rounded-lg object-cover" />;
  }
  return (
    <p className="flex items-center gap-2 rounded-lg bg-foreground/10 px-3 py-2 text-[13px] font-medium">
      {tipo === "VIDEO" ? <Video className="size-4 shrink-0" /> : <FileText className="size-4 shrink-0" />}
      <span className="min-w-0 break-all">{archivo?.name ?? fijo?.fileName}</span>
    </p>
  );
}

/** La plantilla tal como la verá el cliente. `values`: los datos ya escritos; `archivo`: el elegido para este envío; `borrador`: se está escribiendo en el formulario. */
export function VistaPlantilla({ template, values, archivo, borrador }: { template: MessageTemplate; values?: TemplateValues; archivo?: File | null; borrador?: boolean }) {
  const { structure } = template;
  // Con datos: lo escrito va en su sitio y lo que falta se resalta con su nombre. Sin datos: el texto tal cual.
  const texto = (parte: "header" | "body", contenido: string) =>
    values
      ? partes(parte, contenido, values).map((p, i) =>
          p.falta ? (
            <mark key={i} className="rounded bg-warning/20 px-1 font-medium text-foreground underline decoration-warning decoration-dotted underline-offset-2">
              {p.texto}
            </mark>
          ) : (
            p.texto
          ),
        )
      : contenido;
  return (
    <div aria-label="Vista previa" role="group" className="space-y-2 rounded-xl bg-surface-2 p-3 text-[13.5px] break-words whitespace-pre-wrap">
      {structure.headerMedia ? <Archivo template={template} archivo={archivo} borrador={borrador} /> : null}
      {structure.header ? <p className="font-semibold">{texto("header", structure.header)}</p> : null}
      <p>{structure.body ? texto("body", structure.body) : borrador ? <span className="text-muted">Escribe el mensaje para verlo aquí.</span> : "(sin texto)"}</p>
      {structure.footer ? <p className="text-[12px] text-muted">{structure.footer}</p> : null}
      {structure.buttons.length ? (
        <div className="flex flex-wrap gap-1.5">
          {structure.buttons.map((b, i) => (
            <span key={i} className="rounded-lg border border-border bg-surface px-2.5 py-1 text-[12px] text-brand">
              {b}
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
}

"use client";

import { useEffect, useMemo } from "react";
import { FileText, Video } from "lucide-react";
import { useTemplateMedia } from "../hooks/use-inbox";
import { fillText, type TemplateValues } from "../lib/plantillas";
import type { MessageTemplate } from "../types";

const NOMBRE = { IMAGE: "imagen", VIDEO: "video", DOCUMENT: "documento" } as const;

/** El archivo del encabezado: el elegido ahora, el fijo de la plantilla o el aviso de que se elige al enviar. */
function Archivo({ template, archivo }: { template: MessageTemplate; archivo?: File | null }) {
  const tipo = template.structure.headerMedia!;
  const fijo = template.structure.needsMedia ? null : (template.media ?? null);
  const local = useMemo(() => (archivo && tipo === "IMAGE" ? URL.createObjectURL(archivo) : null), [archivo, tipo]);
  useEffect(() => (local ? () => URL.revokeObjectURL(local) : undefined), [local]);
  const guardada = useTemplateMedia(template.id, fijo?.sizeBytes, tipo === "IMAGE" && Boolean(fijo) && !archivo);

  if (!archivo && !fijo) {
    return <p className="rounded-lg border border-dashed border-border px-3 py-4 text-center text-[12px] text-muted">Aquí va {tipo === "IMAGE" ? "la" : "el"} {NOMBRE[tipo]}: se elige al enviar.</p>;
  }
  if (tipo === "IMAGE") {
    const src = local ?? guardada.data;
    if (!src && guardada.isPending) return <div role="status" aria-label="Cargando imagen" className="h-40 w-full animate-pulse rounded-lg bg-foreground/10" />;
    if (!src) return <p className="text-[12px] text-muted italic">📷 Imagen · no se pudo mostrar aquí, pero se envía con la plantilla.</p>;
    // Es una dirección del propio navegador: next/image no aplica.
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={src} alt="Imagen de la plantilla" className="max-h-48 w-full rounded-lg object-cover" />;
  }
  return (
    <p className="flex items-center gap-2 rounded-lg bg-foreground/10 px-3 py-2 text-[13px] font-medium">
      {tipo === "VIDEO" ? <Video className="size-4 shrink-0" /> : <FileText className="size-4 shrink-0" />}
      <span className="min-w-0 break-all">{archivo?.name ?? fijo?.fileName}</span>
    </p>
  );
}

/** La plantilla tal como la verá el cliente. `values`: los datos ya escritos; `archivo`: el elegido para este envío. */
export function VistaPlantilla({ template, values, archivo }: { template: MessageTemplate; values?: TemplateValues; archivo?: File | null }) {
  const { structure } = template;
  const texto = (parte: "header" | "body", contenido: string) => (values ? fillText(parte, contenido, values) : contenido);
  return (
    <div aria-label="Vista previa" role="group" className="space-y-2 rounded-xl bg-surface-2 p-3 text-[13.5px] break-words whitespace-pre-wrap">
      {structure.headerMedia ? <Archivo template={template} archivo={archivo} /> : null}
      {structure.header ? <p className="font-semibold">{texto("header", structure.header)}</p> : null}
      <p>{texto("body", structure.body) || "(sin texto)"}</p>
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

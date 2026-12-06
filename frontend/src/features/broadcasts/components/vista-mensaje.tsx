"use client";

import { FileText, Video } from "lucide-react";
import { useMiniaturaDeBiblioteca } from "@/features/inbox/hooks/use-inbox";
import { partes } from "@/features/inbox/lib/plantillas";
import type { MessageTemplate } from "@/features/inbox/types";
import type { ArchivoDeBiblioteca } from "@/features/inbox/lib/biblioteca";
import { NOMBRE_ARCHIVO } from "../lib/borrador";

function Archivo({ template, elegido }: { template: MessageTemplate; elegido: ArchivoDeBiblioteca | null }) {
  const tipo = template.structure.headerMedia!;
  const foto = useMiniaturaDeBiblioteca(elegido?.id ?? "", tipo === "IMAGE" && !!elegido);
  const articulo = tipo === "IMAGE" ? "la" : "el";
  if (!elegido) {
    const fijo = !template.structure.needsMedia ? template.media?.fileName : null;
    return fijo ? (
      <p className="flex items-center gap-2 rounded-lg bg-foreground/10 px-3 py-2 text-[13px] font-medium">
        <FileText className="size-4 shrink-0" />
        <span className="min-w-0 break-all">{fijo}</span>
      </p>
    ) : (
      <p className="rounded-lg border border-dashed border-border px-3 py-4 text-center text-[12px] text-muted">
        Aquí va {articulo} {NOMBRE_ARCHIVO[tipo]}: elígela en el paso 2.
      </p>
    );
  }
  if (tipo === "IMAGE" && foto.data) {
    return (
      <div className="space-y-1">
        {/* Es una dirección del propio navegador: next/image no aplica. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={foto.data} alt="" className="max-h-48 w-full rounded-lg object-cover" />
        <p className="text-[11px] break-all text-muted">{elegido.fileName ?? "Imagen elegida"}</p>
      </div>
    );
  }
  return (
    <p className="flex items-center gap-2 rounded-lg bg-foreground/10 px-3 py-2 text-[13px] font-medium">
      {tipo === "VIDEO" ? <Video className="size-4 shrink-0" /> : <FileText className="size-4 shrink-0" />}
      <span className="min-w-0 break-all">{elegido.fileName ?? NOMBRE_ARCHIVO[tipo]}</span>
    </p>
  );
}

/** El mensaje tal como llegará: lo escrito en su sitio y lo que falta marcado con su nombre. */
export function VistaMensaje({ template, valores, notas = [], archivo = null }: { template: MessageTemplate; valores: Record<string, string>; notas?: string[]; archivo?: ArchivoDeBiblioteca | null }) {
  const { structure } = template;
  const texto = (parte: "header" | "body", contenido: string) =>
    partes(parte, contenido, valores).map((p, i) =>
      p.falta ? (
        <mark key={i} className="rounded bg-warning/20 px-1 font-medium text-foreground underline decoration-warning decoration-dotted underline-offset-2">
          {p.texto}
        </mark>
      ) : (
        p.texto
      ),
    );
  return (
    <div aria-label="Vista previa" role="group" className="space-y-2 rounded-xl bg-surface-2 p-3 text-[13.5px] break-words whitespace-pre-wrap">
      {structure.headerMedia ? <Archivo template={template} elegido={archivo} /> : null}
      {structure.header ? <p className="font-semibold">{texto("header", structure.header)}</p> : null}
      <p>{structure.body ? texto("body", structure.body) : "(sin texto)"}</p>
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
      {notas.map((n) => (
        <p key={n} className="border-t border-border pt-2 text-[12px] whitespace-normal text-muted">
          {n}
        </p>
      ))}
    </div>
  );
}
